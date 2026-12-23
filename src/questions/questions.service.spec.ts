import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AnswersService } from 'src/answers/answers.service';
import { Answer } from 'src/entities/answer.entity';
import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizService } from 'src/quiz/quiz.service';
import { SessionService } from 'src/sessions/session.service';
import { QuestionsService } from './questions.service';
import { QuestionMediaService } from './services/question-media.service';
import { QuestionMutationService } from './services/question-mutation.service';
import { QuestionQueryService } from './services/question-query.service';

describe('QuestionsService', () => {
  let service: QuestionsService;
  let questionRepo: {
    findOne: jest.Mock;
    find: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    remove: jest.Mock;
  };
  let answerRepo: {
    find: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    remove: jest.Mock;
  };
  let quizRepo: {
    findOne: jest.Mock;
  };
  let quizService: {
    hasAttempts: jest.Mock;
    findOne: jest.Mock;
  };
  let sessionService: {
    findOne: jest.Mock;
  };
  let answersService: {
    create: jest.Mock;
  };
  let mediaService: {
    deleteFile: jest.Mock;
    deleteFiles: jest.Mock;
  };

  beforeEach(async () => {
    questionRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn((entity: unknown) => Promise.resolve(entity)),
      create: jest.fn((dto: unknown) => dto),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    answerRepo = {
      find: jest.fn(),
      save: jest.fn((entities: unknown) => Promise.resolve(entities)),
      create: jest.fn((dto: unknown) => dto),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    quizRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'quiz-1' }),
    };
    quizService = {
      hasAttempts: jest.fn().mockResolvedValue(false),
      findOne: jest.fn().mockResolvedValue({ id: 'quiz-1' }),
    };
    sessionService = {
      findOne: jest.fn().mockResolvedValue({ id: 'session-1' }),
    };
    answersService = {
      create: jest.fn().mockResolvedValue({ id: 'ans-1' }),
    };
    mediaService = {
      deleteFile: jest.fn().mockResolvedValue(undefined),
      deleteFiles: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        QuestionsService,
        QuestionQueryService,
        QuestionMutationService,
        { provide: QuestionMediaService, useValue: mediaService },
        { provide: getRepositoryToken(Question), useValue: questionRepo },
        { provide: getRepositoryToken(Answer), useValue: answerRepo },
        { provide: getRepositoryToken(Quiz), useValue: quizRepo },
        { provide: QuizService, useValue: quizService },
        { provide: SessionService, useValue: sessionService },
        { provide: AnswersService, useValue: answersService },
      ],
    }).compile();

    service = module.get<QuestionsService>(QuestionsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('creates ABCD answer rows when editing a multiple_choice question that had 0 answers due to schema sync reset', async () => {
    const brokenQuestion = {
      id: 'q-broken',
      questionText: 'Old voice note question',
      questionType: 'multiple_choice',
      answers: [],
      quiz: { id: 'quiz-1' },
    };
    questionRepo.findOne.mockResolvedValue(brokenQuestion);
    answerRepo.find.mockResolvedValue([]);

    const savedAnswers = await service.update(
      'q-broken',
      {
        questionText: 'Updated ABCD Question',
        questionType: 'multiple_choice',
        answer: ['Opsi A', 'Opsi B', 'Opsi C', 'Opsi D'],
        answers: 2,
      },
      undefined,
      undefined,
      false,
    );

    expect(questionRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        questionText: 'Updated ABCD Question',
        questionType: 'multiple_choice',
      }),
    );
    expect(answerRepo.create).toHaveBeenCalledTimes(4);
    expect(savedAnswers).toEqual([
      expect.objectContaining({ answer: 'Opsi A', isCorrect: false }),
      expect.objectContaining({ answer: 'Opsi B', isCorrect: false }),
      expect.objectContaining({ answer: 'Opsi C', isCorrect: true }),
      expect.objectContaining({ answer: 'Opsi D', isCorrect: false }),
    ]);
  });

  it('allows switching a broken multiple_choice question (0 answers) back to voice_note even if quiz already has attempts', async () => {
    const brokenQuestion = {
      id: 'q-broken-vn',
      questionText: 'Speak this phrase',
      questionType: 'multiple_choice',
      answers: [],
      quiz: { id: 'quiz-1' },
    };
    questionRepo.findOne.mockResolvedValue(brokenQuestion);
    answerRepo.find.mockResolvedValue([]);

    const updated = await service.update(
      'q-broken-vn',
      {
        questionText: 'Ucapkan salam bahasa Jepang',
        questionType: 'voice_note',
        expectedAnswerText: 'Ohayou gozaimasu',
        similarityThreshold: 80,
        voiceLanguage: 'ja-JP',
      },
      undefined,
      undefined,
      false, // allowTypeSwitch=false (attempted quiz), should still allow recovery
    );

    expect(updated).toEqual(
      expect.objectContaining({
        questionType: 'voice_note',
        expectedAnswerText: 'Ohayou gozaimasu',
        similarityThreshold: 80,
        voiceLanguage: 'ja-JP',
      }),
    );
  });

  it('updates existing 4 ABCD answers in place when oldAnswers already exist', async () => {
    const existingAnswers = [
      { id: 'a1', answer: 'Old A', isCorrect: true, image: null, audio: null },
      { id: 'a2', answer: 'Old B', isCorrect: false, image: null, audio: null },
      { id: 'a3', answer: 'Old C', isCorrect: false, image: null, audio: null },
      { id: 'a4', answer: 'Old D', isCorrect: false, image: null, audio: null },
    ];
    questionRepo.findOne.mockResolvedValue({
      id: 'q-valid',
      questionText: 'Valid MC',
      questionType: 'multiple_choice',
      answers: existingAnswers,
      quiz: { id: 'quiz-1' },
    });
    answerRepo.find.mockResolvedValue(existingAnswers);

    const result = await service.update(
      'q-valid',
      {
        questionText: 'Valid MC Edited',
        questionType: 'multiple_choice',
        answer: ['New A', 'New B', 'New C', 'New D'],
        answers: 1,
      },
      undefined,
      undefined,
      false,
    );

    expect(result).toEqual([
      expect.objectContaining({ id: 'a1', answer: 'New A', isCorrect: false }),
      expect.objectContaining({ id: 'a2', answer: 'New B', isCorrect: true }),
      expect.objectContaining({ id: 'a3', answer: 'New C', isCorrect: false }),
      expect.objectContaining({ id: 'a4', answer: 'New D', isCorrect: false }),
    ]);
  });

  it('throws BadRequestException if attempted quiz with valid existing answers tries to change answer count', async () => {
    const existingAnswers = [
      { id: 'a1', answer: 'Old A', isCorrect: true, image: null, audio: null },
      { id: 'a2', answer: 'Old B', isCorrect: false, image: null, audio: null },
      { id: 'a3', answer: 'Old C', isCorrect: false, image: null, audio: null },
      { id: 'a4', answer: 'Old D', isCorrect: false, image: null, audio: null },
    ];
    questionRepo.findOne.mockResolvedValue({
      id: 'q-valid',
      questionText: 'Valid MC',
      questionType: 'multiple_choice',
      answers: existingAnswers,
      quiz: { id: 'quiz-1' },
    });
    answerRepo.find.mockResolvedValue(existingAnswers);

    await expect(
      service.update(
        'q-valid',
        {
          questionText: 'Valid MC',
          questionType: 'multiple_choice',
          answer: ['Only 2', 'Options'],
          answers: 0,
        },
        undefined,
        undefined,
        false,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  describe('workflow methods', () => {
    it('cleans up uploaded files and returns locked when creating on an attempted quiz', async () => {
      quizService.hasAttempts.mockResolvedValue(true);

      const result = await service.createForQuiz(
        'quiz-1',
        { quizId: 'quiz-1', questionText: 'Q1', options: ['A'] },
        {
          uploadedImageUrls: ['/asset/quiz_question/q1.png'],
          uploadedAnswerAudioUrls: ['/asset/quiz_answer/audio/a1.mp3'],
        },
      );

      expect(result).toEqual({ status: 'locked', redirectUrl: '/quiz/quiz-1' });
      expect(mediaService.deleteFiles).toHaveBeenCalledWith([
        '/asset/quiz_question/q1.png',
        '/asset/quiz_answer/audio/a1.mp3',
      ]);
      expect(questionRepo.save).not.toHaveBeenCalled();
    });

    it('cleans up uploaded files when createForQuiz validation fails', async () => {
      const result = await service.createForQuiz(
        'quiz-1',
        {
          quizId: 'quiz-1',
          questionText: 'Q1',
          questionType: 'multiple_choice',
          options: ['A'],
        },
        {
          uploadedImageUrls: ['/q.png'],
          uploadedAudioUrls: ['/q.mp3'],
        },
      );

      expect(result).toEqual({
        status: 'error',
        message:
          'Question can only have one type of media: an image or a voice note.',
        redirectUrl: '/quiz/quiz-1',
      });
      expect(mediaService.deleteFiles).toHaveBeenCalledWith([
        '/q.png',
        '/q.mp3',
      ]);
    });

    it('creates question and answers on createForQuiz success', async () => {
      questionRepo.save.mockResolvedValue({ id: 'q-new' });

      const result = await service.createForQuiz(
        'quiz-1',
        {
          quizId: 'quiz-1',
          questionText: 'Q1',
          questionType: 'multiple_choice',
          options: ['Opt A', 'Opt B'],
          answers: 1,
        },
        {
          uploadedImageUrls: ['/q.png'],
          uploadedAnswerImageUrls: ['/a.png', null, null, null],
        },
      );

      expect(result).toEqual({ status: 'ok', redirectUrl: '/quiz/quiz-1' });
      expect(answersService.create).toHaveBeenCalledTimes(2);
      expect(answersService.create).toHaveBeenNthCalledWith(1, {
        questionsId: 'q-new',
        answer: 'Opt A',
        image: '/a.png',
        audio: null,
        is_correct: false,
      });
      expect(answersService.create).toHaveBeenNthCalledWith(2, {
        questionsId: 'q-new',
        answer: 'Opt B',
        image: null,
        audio: null,
        is_correct: true,
      });
      expect(mediaService.deleteFiles).not.toHaveBeenCalled();
    });

    it('deletes obsolete media only after updateForQuiz DB save succeeds', async () => {
      const existingAnswers = [
        {
          id: 'a1',
          answer: 'Old A',
          isCorrect: true,
          image: '/old-a.png',
          audio: null,
        },
      ];
      questionRepo.findOne.mockResolvedValue({
        id: 'q-1',
        questionText: 'Old Q',
        questionType: 'multiple_choice',
        image: '/old-q.png',
        audio: null,
        answers: existingAnswers,
        quiz: { id: 'quiz-1' },
      });
      answerRepo.find.mockResolvedValue(existingAnswers);

      const result = await service.updateForQuiz(
        'q-1',
        'quiz-1',
        {
          questionText: 'Updated Q',
          questionType: 'multiple_choice',
          answer: ['New A'],
          answers: 0,
        },
        {
          uploadedImageUrls: ['/new-q.png'],
          removeAnswerImageA: 'true',
        },
      );

      expect(result).toEqual({ status: 'ok', redirectUrl: '/quiz/quiz-1' });
      expect(mediaService.deleteFiles).toHaveBeenCalledWith([
        '/old-q.png',
        '/old-a.png',
      ]);
      expect(answerRepo.save.mock.invocationCallOrder[0]).toBeLessThan(
        mediaService.deleteFiles.mock.invocationCallOrder[0],
      );
    });

    it('deletes question media only after removeForQuiz DB delete succeeds', async () => {
      const question = {
        id: 'q-1',
        image: '/q.png',
        audio: '/q.mp3',
        answers: [{ id: 'a1', image: '/a1.png', audio: '/a1.mp3' }],
      };
      questionRepo.findOne.mockResolvedValue(question);
      answerRepo.find.mockResolvedValue(question.answers);

      const result = await service.removeForQuiz('q-1', 'quiz-1');

      expect(result).toEqual({ status: 'ok', redirectUrl: '/quiz/quiz-1' });
      expect(questionRepo.remove).toHaveBeenCalledWith(question);
      expect(mediaService.deleteFiles).toHaveBeenCalledWith([
        '/q.png',
        '/q.mp3',
        '/a1.png',
        '/a1.mp3',
      ]);
      expect(questionRepo.remove.mock.invocationCallOrder[0]).toBeLessThan(
        mediaService.deleteFiles.mock.invocationCallOrder[0],
      );
    });

    it('returns locked without deleting DB or files when removeForQuiz quiz has attempts', async () => {
      quizService.hasAttempts.mockResolvedValue(true);

      const result = await service.removeForQuiz('q-1', 'quiz-1');

      expect(result).toEqual({ status: 'locked', redirectUrl: '/quiz/quiz-1' });
      expect(questionRepo.remove).not.toHaveBeenCalled();
      expect(mediaService.deleteFiles).not.toHaveBeenCalled();
    });

    it('returns view-models for create, edit, and session quiz pages', async () => {
      questionRepo.findOne.mockResolvedValue({
        id: 'q-1',
        questionType: 'multiple_choice',
        answers: [{ id: 'a1' }],
        quiz: { id: 'quiz-1' },
      });
      questionRepo.find.mockResolvedValue([{ id: 'q-1' }]);
      quizService.hasAttempts.mockResolvedValue(true);

      const createData = await service.getCreateFormViewData('quiz-1');
      const editData = await service.getEditFormViewData('q-1');
      const sessionData = await service.getSessionQuizViewData(
        'session-1',
        'course-1',
      );

      expect(createData).toEqual({ quiz: { id: 'quiz-1' } });
      expect(editData.isAttempted).toBe(true);
      expect(editData.question).toMatchObject({ id: 'q-1' });
      expect(sessionData).toEqual({
        questions: [{ id: 'q-1' }],
        session: { id: 'session-1' },
        courseId: 'course-1',
      });
    });
  });
});
