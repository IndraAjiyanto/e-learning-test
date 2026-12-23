import { Test, TestingModule } from '@nestjs/testing';
import type { Request, Response } from 'express';
import { QuizController } from './quiz.controller';
import { QuizService } from './quiz.service';
import { UsersService } from 'src/users/users.service';

describe('QuizController', () => {
  let controller: QuizController;
  let quizService: {
    findOne: jest.Mock;
    countScores: jest.Mock;
    findQuestions: jest.Mock;
  };

  beforeEach(async () => {
    quizService = {
      findOne: jest.fn(),
      countScores: jest.fn(),
      findQuestions: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [QuizController],
      providers: [
        { provide: QuizService, useValue: quizService },
        { provide: UsersService, useValue: {} },
      ],
    }).compile();

    controller = module.get<QuizController>(QuizController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('preserves flash messages when redirecting a syllabus quiz to detail page', async () => {
    quizService.findOne.mockResolvedValue({
      id: 'quiz-1',
      syllabus: { id: 'syl-1' },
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
});
