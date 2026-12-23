import { Test, TestingModule } from '@nestjs/testing';
import type { Request, Response } from 'express';
import { CreateQuizDto } from './dto/create-quiz.dto';
import { QuizController } from './quiz.controller';
import { QuizService } from './quiz.service';

describe('QuizController', () => {
  let controller: QuizController;
  let quizService: {
    findOne: jest.Mock;
    resolveAdminDetailPage: jest.Mock;
    resolveQuizOverviewPage: jest.Mock;
    resolveStartQuizPage: jest.Mock;
    createForWeek: jest.Mock;
    updateQuiz: jest.Mock;
    removeForWeek: jest.Mock;
  };

  beforeEach(async () => {
    quizService = {
      findOne: jest.fn(),
      resolveAdminDetailPage: jest.fn(),
      resolveQuizOverviewPage: jest.fn(),
      resolveStartQuizPage: jest.fn(),
      createForWeek: jest.fn(),
      updateQuiz: jest.fn(),
      removeForWeek: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [QuizController],
      providers: [{ provide: QuizService, useValue: quizService }],
    }).compile();

    controller = module.get<QuizController>(QuizController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('preserves flash messages when redirecting a syllabus quiz to detail page', async () => {
    quizService.resolveAdminDetailPage.mockResolvedValue({
      status: 'redirect_syllabus',
      redirectUrl: '/syllabus/quiz/detail/quiz-1',
    });
    const flash = jest.fn();
    const redirect = jest.fn();
    const req = { flash } as unknown as Request;
    const res = {
      redirect,
      locals: {
        toast: {
          title: 'Question Created',
          description: 'The new question has been added to this quiz.',
        },
      },
    } as unknown as Response;

    await controller.findOne('quiz-1', res, req);

    expect(flash).toHaveBeenCalledWith(
      'toast',
      JSON.stringify({
        title: 'Question Created',
        description: 'The new question has been added to this quiz.',
      }),
    );
    expect(redirect).toHaveBeenCalledWith('/syllabus/quiz/detail/quiz-1');
  });

  it('renders admin quiz detail view when not a syllabus quiz', async () => {
    const user = { id: 'admin-1', role: 'admin' };
    quizService.resolveAdminDetailPage.mockResolvedValue({
      status: 'render',
      quiz: { id: 'quiz-1' },
      questions: [{ id: 'q-1' }],
      isAttempted: true,
    });
    const render = jest.fn();
    const req = { user } as unknown as Request;
    const res = { render } as unknown as Response;

    await controller.findOne('quiz-1', res, req);

    expect(render).toHaveBeenCalledWith('admin/quiz/detail', {
      user,
      quiz: { id: 'quiz-1' },
      questions: [{ id: 'q-1' }],
      isAttempted: true,
    });
  });

  it('flashes error and redirects when create fails', async () => {
    quizService.createForWeek.mockResolvedValue({
      status: 'error',
      message: 'Weeks not found',
      redirectUrl: '/week/week-1',
    });
    const flash = jest.fn();
    const redirect = jest.fn();
    const req = { flash } as unknown as Request;
    const res = { redirect } as unknown as Response;

    await controller.create('week-1', {} as CreateQuizDto, res, req);

    expect(flash).toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith('/week/week-1');
  });

  it('flashes error and redirects when quiz overview is locked', async () => {
    quizService.resolveQuizOverviewPage.mockResolvedValue({
      status: 'locked',
      message: 'Complete the previous session before taking this quiz.',
      redirectUrl: '/learning',
    });
    const flash = jest.fn();
    const redirect = jest.fn();
    const req = { user: { id: 'u-1' }, flash } as unknown as Request;
    const res = { redirect } as unknown as Response;

    await controller.formQuiz('quiz-1', res, req);

    expect(flash).toHaveBeenCalledWith(
      'error',
      'Complete the previous session before taking this quiz.',
    );
    expect(redirect).toHaveBeenCalledWith('/learning');
  });

  it('renders quiz start page with remainingTime only when check is false', async () => {
    const user = { id: 'u-1' };
    quizService.resolveStartQuizPage.mockResolvedValue({
      status: 'render',
      quizId: 'quiz-1',
      quiz: { id: 'quiz-1' },
      pertanyaan: [],
      savedAnswers: {},
      savedVoiceAnswers: {},
      hasVoiceNote: false,
      hasMultipleChoice: true,
      isOngoing: true,
      check: true,
    });
    const render = jest.fn();
    const req = { user } as unknown as Request;
    const res = { render } as unknown as Response;

    await controller.startQuiz('quiz-1', res, req);

    const renderCall = render.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    const renderedProps = renderCall[1];
    expect(render).toHaveBeenCalledWith('user/quiz/start', expect.any(Object));
    expect('remainingTime' in renderedProps).toBe(false);
    expect(renderedProps.bareShell).toBe(true);
  });

  it('flashes toast and redirects when quiz is already passed on start', async () => {
    quizService.resolveStartQuizPage.mockResolvedValue({
      status: 'already_passed',
      redirectUrl: '/quiz/form/quiz-1',
    });
    const flash = jest.fn();
    const redirect = jest.fn();
    const req = { user: { id: 'u-1' }, flash } as unknown as Request;
    const res = { redirect } as unknown as Response;

    await controller.startQuiz('quiz-1', res, req);

    expect(flash).toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith('/quiz/form/quiz-1');
  });

  it('redirects after update and remove workflows', async () => {
    quizService.updateQuiz.mockResolvedValue({
      status: 'ok',
      redirectUrl: '/syllabus/quiz/detail/quiz-1',
    });
    quizService.removeForWeek.mockResolvedValue({
      status: 'ok',
      redirectUrl: '/week/week-1',
    });
    const flash = jest.fn();
    const redirect = jest.fn();
    const req = { flash } as unknown as Request;
    const res = { redirect } as unknown as Response;

    await controller.update('quiz-1', {}, res, req);
    expect(redirect).toHaveBeenLastCalledWith('/syllabus/quiz/detail/quiz-1');

    await controller.remove('week-1', 'quiz-1', res, req);
    expect(redirect).toHaveBeenLastCalledWith('/week/week-1');
  });
});
