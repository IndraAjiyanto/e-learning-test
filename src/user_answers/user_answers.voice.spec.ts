import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as fs from 'fs/promises';

jest.mock('fs/promises', () => ({
  mkdir: jest.fn().mockResolvedValue(undefined),
  writeFile: jest.fn().mockResolvedValue(undefined),
  unlink: jest.fn().mockResolvedValue(undefined),
}));
import { Answer } from 'src/entities/answer.entity';
import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Score } from 'src/entities/score.entity';
import { Session } from 'src/entities/session.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { User } from 'src/entities/user.entity';
import { UserAnswer } from 'src/entities/user_answer.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { UserAnswersService } from './user_answers.service';

describe('UserAnswersService (Voice Note Quiz)', () => {
  let service: UserAnswersService;
  const mockUserAnswerRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((x: unknown) => x),
    save: jest.fn(),
    delete: jest.fn(),
  };
  const mockQuestionRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    findBy: jest.fn(),
  };
  const mockAnswerRepo = {
    findOne: jest.fn(),
    findBy: jest.fn(),
  };
  const mockUserRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    findBy: jest.fn(),
  };
  const mockScoreRepo = {
    save: jest.fn(),
  };
  const mockQuizRepo = {
    findOne: jest.fn(),
  };
  const emptyRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn((x: unknown) => x),
    update: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    (fs.mkdir as jest.Mock).mockResolvedValue(undefined);
    (fs.writeFile as jest.Mock).mockResolvedValue(undefined);
    (fs.unlink as jest.Mock).mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserAnswersService,
        {
          provide: getRepositoryToken(UserAnswer),
          useValue: mockUserAnswerRepo,
        },
        { provide: getRepositoryToken(Question), useValue: mockQuestionRepo },
        { provide: getRepositoryToken(Answer), useValue: mockAnswerRepo },
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: getRepositoryToken(Score), useValue: mockScoreRepo },
        { provide: getRepositoryToken(Quiz), useValue: mockQuizRepo },
        { provide: getRepositoryToken(WeekProgress), useValue: emptyRepo },
        { provide: getRepositoryToken(Weeks), useValue: emptyRepo },
        { provide: getRepositoryToken(UserCourse), useValue: emptyRepo },
        { provide: getRepositoryToken(SessionProgress), useValue: emptyRepo },
        { provide: getRepositoryToken(Session), useValue: emptyRepo },
      ],
    }).compile();

    service = module.get<UserAnswersService>(UserAnswersService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('saves voice note answer, computes similarity, and removes previous recording on re-record', async () => {
    mockQuestionRepo.findOne.mockResolvedValue({
      id: 'q1',
      questionType: 'voice_note',
      expectedAnswerText: 'selamat pagi dunia',
      similarityThreshold: 75,
      voiceLanguage: 'id-ID',
      quiz: { id: 'quiz1' },
    });
    mockUserRepo.findOne.mockResolvedValue({ id: 'u1' });
    mockUserAnswerRepo.findOne.mockResolvedValue({
      id: 'ua1',
      voiceAudioUrl: '/asset/user_quiz_voice/old.webm',
      voiceAttemptCount: 1,
    });

    const fakeFile = {
      originalname: 'voice-note.webm',
      mimetype: 'audio/webm;codecs=opus',
      size: 1024,
      buffer: Buffer.from('fake-audio'),
    } as Express.Multer.File;

    const result = await service.saveVoiceAnswer(
      'u1',
      'q1',
      'Selamat pagi dunia!',
      fakeFile,
    );

    expect(result.voiceAudioUrl).toMatch(
      /^\/asset\/user_quiz_voice\/.*\.webm$/,
    );
    expect(result.transcriptText).toBe('Selamat pagi dunia!');
    expect(result.similarityScore).toBe(100);
    expect(result.similarityThreshold).toBe(75);
    expect(result.isCorrect).toBe(true);
    expect(result.attemptCount).toBe(2);
    expect(result.maxAttempts).toBe(3);
    expect(mockUserAnswerRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        transcriptText: 'Selamat pagi dunia!',
        similarityScore: 100,
        isCorrect: true,
        voiceAttemptCount: 2,
      }),
    );
    expect(fs.unlink).toHaveBeenCalled();
  });

  it('rejects saving voice note after reaching 3 attempts limit', async () => {
    mockQuestionRepo.findOne.mockResolvedValue({
      id: 'q1',
      questionType: 'voice_note',
      expectedAnswerText: 'selamat pagi dunia',
      similarityThreshold: 75,
      voiceLanguage: 'id-ID',
    });
    mockUserRepo.findOne.mockResolvedValue({ id: 'u1' });
    mockUserAnswerRepo.findOne.mockResolvedValue({
      id: 'ua1',
      voiceAudioUrl: '/asset/user_quiz_voice/old.webm',
      voiceAttemptCount: 3,
    });

    await expect(
      service.saveVoiceAnswer('u1', 'q1', 'selamat pagi'),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects empty transcript for voice note answer', async () => {
    mockQuestionRepo.findOne.mockResolvedValue({
      id: 'q1',
      questionType: 'voice_note',
      expectedAnswerText: 'halo',
      similarityThreshold: 75,
      voiceLanguage: 'id-ID',
    });
    mockUserRepo.findOne.mockResolvedValue({ id: 'u1' });

    await expect(service.saveVoiceAnswer('u1', 'q1', '   ')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('grades mixed voice_note and multiple_choice quiz and stores voice details in Score', async () => {
    const qVoice = {
      id: 'q-voice',
      questionText: 'Ucapkan salam',
      questionType: 'voice_note',
      expectedAnswerText: 'selamat pagi apa kabar',
      similarityThreshold: 75,
      voiceLanguage: 'id-ID',
    };
    const qMc = {
      id: 'q-mc',
      questionText: 'Pilih satu',
      questionType: 'multiple_choice',
    };

    mockQuestionRepo.find.mockResolvedValue([qVoice, qMc]);
    mockAnswerRepo.findBy.mockResolvedValue([
      { id: 'ans-ok', isCorrect: true },
    ]);
    mockUserRepo.findOne.mockResolvedValue({
      id: 'u1',
      quizStart: true,
      countdownQuiz: new Date(),
    });
    mockQuizRepo.findOne.mockResolvedValue({
      id: 'quiz1',
      minScore: 50,
      weeks: null,
      syllabus: null,
    });
    mockUserAnswerRepo.find.mockResolvedValue([
      { id: 'ua1', voiceAudioUrl: '/asset/user_quiz_voice/rec.webm' },
    ]);

    const userAnswers = [
      {
        id: 'ua1',
        question: qVoice,
        answer: null,
        transcriptText: 'selamat pagi apa kabar',
        voiceAudioUrl: '/asset/user_quiz_voice/rec.webm',
      },
      {
        id: 'ua2',
        question: qMc,
        answer: { id: 'ans-ok', isCorrect: true },
      },
    ] as unknown as UserAnswer[];

    await service.createScore(userAnswers, 'quiz1', 'u1');

    expect(mockScoreRepo.save).toHaveBeenCalledTimes(1);
    const savedCall = mockScoreRepo.save.mock.calls[0] as [
      { score: number; details: string },
    ];
    expect(savedCall[0].score).toBe(100);
    expect(savedCall[0].details).toContain('"similarityScore":100');
    expect(mockUserAnswerRepo.delete).toHaveBeenCalled();
  });
});
