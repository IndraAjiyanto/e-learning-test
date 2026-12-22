import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException } from '@nestjs/common';
import { QuestionsService } from './questions.service';
import { Question } from 'src/entities/question.entity';
import { Session } from 'src/entities/session.entity';
import { Answer } from 'src/entities/answer.entity';
import { Quiz } from 'src/entities/quiz.entity';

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

  beforeEach(async () => {
    questionRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn((entity: unknown) => Promise.resolve(entity)),
      create: jest.fn((dto: unknown) => dto),
      remove: jest.fn(),
    };
    answerRepo = {
      find: jest.fn(),
      save: jest.fn((entities: unknown) => Promise.resolve(entities)),
      create: jest.fn((dto: unknown) => dto),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        QuestionsService,
        { provide: getRepositoryToken(Question), useValue: questionRepo },
        { provide: getRepositoryToken(Session), useValue: {} },
        { provide: getRepositoryToken(Answer), useValue: answerRepo },
        { provide: getRepositoryToken(Quiz), useValue: {} },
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
});
