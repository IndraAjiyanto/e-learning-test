import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Score } from 'src/entities/score.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { User } from 'src/entities/user.entity';
import { UserAnswer } from 'src/entities/user_answer.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { QuizService } from './quiz.service';
import { QuizMediaService } from './services/quiz-media.service';
import { QuizMutationService } from './services/quiz-mutation.service';
import { QuizQueryService } from './services/quiz-query.service';
import { QuizSessionService } from './services/quiz-session.service';

describe('QuizService', () => {
  let service: QuizService;
  let queryService: QuizQueryService;
  let sessionService: QuizSessionService;
  let mutationService: QuizMutationService;
  let mediaService: { deleteQuestionMediaList: jest.Mock };

  let quizRepo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    manager: { getRepository: jest.Mock; transaction: jest.Mock };
  };
  let weeksRepo: { findOne: jest.Mock };
  let scoreRepo: {
    count: jest.Mock;
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let userRepo: { findOne: jest.Mock; save: jest.Mock };
  let questionRepo: { find: jest.Mock };
  let quizProgressRepo: {
    findOne: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let sessionProgressRepo: { find: jest.Mock };
  let userAnswerRepo: { find: jest.Mock; delete: jest.Mock };

  beforeEach(async () => {
    quizRepo = {
      findOne: jest.fn(),
      create: jest.fn((v: unknown) => v),
      save: jest.fn((v: unknown) => Promise.resolve(v)),
      manager: {
        getRepository: jest.fn(),
        transaction: jest.fn(),
      },
    };
    weeksRepo = { findOne: jest.fn() };
    scoreRepo = {
      count: jest.fn(),
      find: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    userRepo = { findOne: jest.fn(), save: jest.fn() };
    questionRepo = { find: jest.fn() };
    quizProgressRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn((v: unknown) => v),
      save: jest.fn(),
    };
    sessionProgressRepo = { find: jest.fn() };
    userAnswerRepo = { find: jest.fn(), delete: jest.fn() };
    mediaService = {
      deleteQuestionMediaList: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        QuizService,
        QuizQueryService,
        QuizSessionService,
        QuizMutationService,
        { provide: QuizMediaService, useValue: mediaService },
        { provide: getRepositoryToken(Quiz), useValue: quizRepo },
        { provide: getRepositoryToken(Weeks), useValue: weeksRepo },
        { provide: getRepositoryToken(Score), useValue: scoreRepo },
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: getRepositoryToken(Question), useValue: questionRepo },
        {
          provide: getRepositoryToken(QuizProgress),
          useValue: quizProgressRepo,
        },
        {
          provide: getRepositoryToken(SessionProgress),
          useValue: sessionProgressRepo,
        },
        { provide: getRepositoryToken(UserAnswer), useValue: userAnswerRepo },
      ],
    }).compile();

    service = module.get<QuizService>(QuizService);
    queryService = module.get<QuizQueryService>(QuizQueryService);
    sessionService = module.get<QuizSessionService>(QuizSessionService);
    mutationService = module.get<QuizMutationService>(QuizMutationService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
    expect(queryService).toBeDefined();
    expect(sessionService).toBeDefined();
    expect(mutationService).toBeDefined();
  });

  describe('resolveAdminDetailPage', () => {
    it('returns redirect_syllabus when quiz belongs to a syllabus', async () => {
      quizRepo.findOne.mockResolvedValue({
        id: 'quiz-1',
        syllabus: { id: 'syl-1' },
      });

      const result = await service.resolveAdminDetailPage('quiz-1');

      expect(result).toEqual({
        status: 'redirect_syllabus',
        redirectUrl: '/syllabus/quiz/detail/quiz-1',
      });
    });

    it('aggregates scoreCount and questions for week quiz detail', async () => {
      quizRepo.findOne.mockResolvedValue({ id: 'quiz-1', syllabus: null });
      scoreRepo.count.mockResolvedValue(2);
      questionRepo.find.mockResolvedValue([{ id: 'q-1' }]);

      const result = await service.resolveAdminDetailPage('quiz-1');

      expect(result).toEqual({
        status: 'render',
        quiz: { id: 'quiz-1', syllabus: null },
        questions: [{ id: 'q-1' }],
        isAttempted: true,
      });
    });
  });

  describe('resolveQuizOverviewPage', () => {
    it('throws NotFoundException when quiz does not exist', async () => {
      quizRepo.findOne.mockResolvedValue(null);
      await expect(
        service.resolveQuizOverviewPage('u-1', 'missing'),
      ).rejects.toThrow(NotFoundException);
    });

    it('returns locked redirect when week quiz is not unlocked', async () => {
      quizRepo.findOne.mockResolvedValue({
        id: 'quiz-1',
        weeks: { course: { id: 'course-1' } },
      });
      quizProgressRepo.findOne.mockResolvedValue(null);

      const result = await service.resolveQuizOverviewPage('u-1', 'quiz-1');

      expect(result).toEqual({
        status: 'locked',
        message: 'Complete the previous session before taking this quiz.',
        redirectUrl: '/program/myProgram/u-1?courseId=course-1',
      });
    });
  });

  describe('resolveStartQuizPage', () => {
    it('fetches saved user answers AFTER getRemainingTime clears stale answers', async () => {
      const callOrder: string[] = [];
      const quiz = {
        id: 'quiz-1',
        minScore: 80,
        duration: 10,
        weeks: { course: { id: 'course-1' } },
      };
      quizRepo.findOne.mockResolvedValue(quiz);
      quizProgressRepo.findOne.mockResolvedValue({ process: true });
      userRepo.findOne.mockResolvedValue({
        id: 'u-1',
        quizStart: false,
        countdownQuiz: null,
      });
      userRepo.save.mockImplementation(() => {
        callOrder.push('save_user_timer');
        return Promise.resolve(undefined);
      });
      scoreRepo.find.mockResolvedValue([]);
      questionRepo.find.mockImplementation(() => {
        callOrder.push('find_questions');
        return Promise.resolve([
          {
            id: 'q-1',
            questionType: 'voice_note',
            expectedAnswerText: 'secret',
          },
        ]);
      });
      userAnswerRepo.find.mockImplementation(() => {
        callOrder.push('find_user_answers');
        return Promise.resolve([]);
      });
      userAnswerRepo.delete.mockImplementation(() => {
        callOrder.push('clear_user_answers');
        return Promise.resolve(undefined);
      });

      const result = await service.resolveStartQuizPage('u-1', 'quiz-1');

      expect(result.status).toBe('render');
      if (result.status === 'render') {
        expect(result.pertanyaan[0].expectedAnswerText).toBeUndefined();
        expect(result.pertanyaan[0].isVoiceNote).toBe(true);
        expect(result.remainingTime).toBe(600);
      }
      expect(callOrder.indexOf('clear_user_answers')).toBeLessThan(
        callOrder.lastIndexOf('find_user_answers'),
      );
    });

    it('returns already_passed when user has already met minScore', async () => {
      quizRepo.findOne.mockResolvedValue({ id: 'quiz-1', minScore: 70 });
      userRepo.findOne.mockResolvedValue({ id: 'u-1' });
      scoreRepo.find.mockResolvedValue([{ score: 85 }]);

      const result = await service.resolveStartQuizPage('u-1', 'quiz-1');

      expect(result).toEqual({
        status: 'already_passed',
        redirectUrl: '/quiz/form/quiz-1',
      });
    });

    it('returns unavailable when quiz has no questions', async () => {
      quizRepo.findOne.mockResolvedValue({ id: 'quiz-1', minScore: 70 });
      userRepo.findOne.mockResolvedValue({ id: 'u-1' });
      scoreRepo.find.mockResolvedValue([]);
      questionRepo.find.mockResolvedValue([]);

      const result = await service.resolveStartQuizPage('u-1', 'quiz-1');

      expect(result).toEqual({
        status: 'unavailable',
        redirectUrl: '/quiz/form/quiz-1',
      });
    });
  });

  describe('mutation workflows', () => {
    it('returns error result from createForWeek when week is missing', async () => {
      weeksRepo.findOne.mockResolvedValue(null);

      const result = await service.createForWeek('week-1', {
        quizName: 'Quiz 1',
        minScore: 70,
        duration: 15,
      });

      expect(result).toEqual({
        status: 'error',
        message: 'Weeks not found',
        redirectUrl: '/week/week-1',
      });
    });

    it('redirects updateQuiz to syllabus detail when quiz belongs to syllabus', async () => {
      const existing = {
        id: 'quiz-1',
        syllabus: { id: 'syl-1' },
        minScore: 70,
      };
      quizRepo.findOne.mockResolvedValue(existing);
      quizRepo.save.mockResolvedValue(existing);

      const result = await service.updateQuiz('quiz-1', {
        quizName: 'Updated',
      });

      expect(result).toEqual({
        status: 'ok',
        redirectUrl: '/syllabus/quiz/detail/quiz-1',
      });
    });

    it('deletes collected media only after transaction succeeds in remove', async () => {
      const order: string[] = [];
      quizRepo.findOne.mockResolvedValue({ id: 'quiz-1' });
      scoreRepo.count.mockResolvedValue(0);
      quizRepo.manager.transaction.mockImplementation(
        async (
          cb: (em: { find: jest.Mock; delete: jest.Mock }) => Promise<unknown>,
        ) => {
          const em = {
            find: jest
              .fn()
              .mockResolvedValueOnce([
                { id: 'q-1', image: '/asset/quiz_question/1.png', audio: null },
              ])
              .mockResolvedValueOnce([
                { image: '/asset/quiz_answer/1.png', audio: null },
              ])
              .mockResolvedValueOnce([
                { voiceAudioUrl: '/asset/user_quiz_voice/1.webm' },
              ]),
            delete: jest.fn().mockResolvedValue(undefined),
          };
          const urls = await cb(em);
          order.push('tx_done');
          return urls;
        },
      );
      mediaService.deleteQuestionMediaList.mockImplementation(() => {
        order.push('media_deleted');
        return Promise.resolve(undefined);
      });

      await service.remove('quiz-1');

      expect(order).toEqual(['tx_done', 'media_deleted']);
      expect(mediaService.deleteQuestionMediaList).toHaveBeenCalledWith([
        '/asset/quiz_question/1.png',
        null,
        '/asset/quiz_answer/1.png',
        null,
        '/asset/user_quiz_voice/1.webm',
      ]);
    });
  });
});
