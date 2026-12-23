import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { QuestionsController } from './questions.controller';
import { QuestionsService } from './questions.service';

jest.mock('src/common/utils/toast.util', () => ({
  flashToast: jest.fn(),
  flashToastError: jest.fn(),
}));

describe('QuestionsController', () => {
  let controller: QuestionsController;
  let questionsService: {
    createForQuiz: jest.Mock;
    getCreateFormViewData: jest.Mock;
    getEditFormViewData: jest.Mock;
    getSessionQuizViewData: jest.Mock;
    updateForQuiz: jest.Mock;
    removeForQuiz: jest.Mock;
  };
  let req: Partial<Request>;
  let res: { render: jest.Mock; redirect: jest.Mock };

  beforeEach(async () => {
    questionsService = {
      createForQuiz: jest.fn(),
      getCreateFormViewData: jest.fn(),
      getEditFormViewData: jest.fn(),
      getSessionQuizViewData: jest.fn(),
      updateForQuiz: jest.fn(),
      removeForQuiz: jest.fn(),
    };
    req = { user: { id: 'u1' } as Express.User, body: {} };
    res = { render: jest.fn(), redirect: jest.fn() };
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [QuestionsController],
      providers: [{ provide: QuestionsService, useValue: questionsService }],
    }).compile();

    controller = module.get<QuestionsController>(QuestionsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('renders create, edit, and session quiz views with expected props', async () => {
    questionsService.getCreateFormViewData.mockResolvedValue({
      quiz: { id: 'quiz-1' },
    });
    await controller.formCreate(
      req as Request,
      res as unknown as Response,
      'quiz-1',
    );
    expect(res.render).toHaveBeenCalledWith('admin/questions/create', {
      user: req.user,
      quiz: { id: 'quiz-1' },
    });

    questionsService.getEditFormViewData.mockResolvedValue({
      question: { id: 'q-1' },
      isAttempted: true,
    });
    await controller.findQuestions(
      req as Request,
      res as unknown as Response,
      'q-1',
    );
    expect(res.render).toHaveBeenCalledWith('admin/questions/edit', {
      user: req.user,
      question: { id: 'q-1' },
      isAttempted: true,
    });

    questionsService.getSessionQuizViewData.mockResolvedValue({
      questions: [{ id: 'q-1' }],
      session: { id: 's-1' },
      courseId: 'c-1',
    });
    await controller.findQuestionsBySession(
      's-1',
      'c-1',
      req as Request,
      res as unknown as Response,
    );
    expect(res.render).toHaveBeenCalledWith('user/quiz/quiz', {
      user: req.user,
      questions: [{ id: 'q-1' }],
      session: { id: 's-1' },
      courseId: 'c-1',
      bareShell: true,
    });
  });

  it('handles create locked, error, and success responses', async () => {
    questionsService.createForQuiz.mockResolvedValueOnce({
      status: 'locked',
      redirectUrl: '/quiz/quiz-1',
    });
    await controller.create(
      res as unknown as Response,
      req as Request,
      { quizId: 'quiz-1', questionText: 'Q' },
      'quiz-1',
    );
    expect(flashToastError).toHaveBeenCalledWith(
      req,
      'Cannot Add Question',
      'Quiz cannot be edited because it has already been attempted by a user.',
    );

    questionsService.createForQuiz.mockResolvedValueOnce({
      status: 'error',
      message: 'Bad input',
      redirectUrl: '/quiz/quiz-1',
    });
    await controller.create(
      res as unknown as Response,
      req as Request,
      { quizId: 'quiz-1', questionText: 'Q' },
      'quiz-1',
    );
    expect(flashToastError).toHaveBeenCalledWith(
      req,
      'Failed to Create Question',
      'Bad input',
    );

    questionsService.createForQuiz.mockResolvedValueOnce({
      status: 'ok',
      redirectUrl: '/quiz/quiz-1',
    });
    await controller.create(
      res as unknown as Response,
      req as Request,
      { quizId: 'quiz-1', questionText: 'Q' },
      'quiz-1',
    );
    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Question Created',
      'The new question has been added to this quiz.',
    );
    expect(res.redirect).toHaveBeenCalledTimes(3);
  });

  it('handles update error and success responses', async () => {
    questionsService.updateForQuiz.mockResolvedValueOnce({
      status: 'error',
      message: 'Failed',
      redirectUrl: '/quiz/quiz-1',
    });
    await controller.update(
      'q-1',
      'quiz-1',
      { questionText: 'Q' },
      req as Request,
      res as unknown as Response,
    );
    expect(flashToastError).toHaveBeenCalledWith(
      req,
      'Failed to Update Question',
      'Failed',
    );

    questionsService.updateForQuiz.mockResolvedValueOnce({
      status: 'ok',
      redirectUrl: '/quiz/quiz-1',
    });
    await controller.update(
      'q-1',
      'quiz-1',
      { questionText: 'Q' },
      req as Request,
      res as unknown as Response,
    );
    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Changes Saved',
      'The question information has been updated.',
    );
  });

  it('handles remove locked, error, and success responses', async () => {
    questionsService.removeForQuiz.mockResolvedValueOnce({
      status: 'locked',
      redirectUrl: '/quiz/quiz-1',
    });
    await controller.remove(
      'quiz-1',
      'q-1',
      req as Request,
      res as unknown as Response,
    );
    expect(flashToastError).toHaveBeenCalledWith(
      req,
      'Cannot Delete Question',
      'Quiz cannot be edited because it has already been attempted by a user.',
    );

    questionsService.removeForQuiz.mockResolvedValueOnce({
      status: 'error',
      message: 'Delete failed',
      redirectUrl: '/quiz/quiz-1',
    });
    await controller.remove(
      'quiz-1',
      'q-1',
      req as Request,
      res as unknown as Response,
    );
    expect(flashToastError).toHaveBeenCalledWith(
      req,
      'Failed to Delete Question',
      'Delete failed',
    );

    questionsService.removeForQuiz.mockResolvedValueOnce({
      status: 'ok',
      redirectUrl: '/quiz/quiz-1',
    });
    await controller.remove(
      'quiz-1',
      'q-1',
      req as Request,
      res as unknown as Response,
    );
    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Question Deleted',
      'The question has been permanently removed.',
    );
  });
});
