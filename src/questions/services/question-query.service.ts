import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Question } from 'src/entities/question.entity';
import { QuizService } from 'src/quiz/quiz.service';
import { SessionService } from 'src/sessions/session.service';
import { Repository } from 'typeorm';
import { hasMissingMultipleChoiceAnswers } from '../mappers/question.mapper';
import {
  QuestionCreateFormViewData,
  QuestionEditFormViewData,
  QuestionSessionQuizViewData,
} from '../questions.types';

@Injectable()
export class QuestionQueryService {
  constructor(
    @InjectRepository(Question)
    private readonly questionRepository: Repository<Question>,
    private readonly quizService: QuizService,
    private readonly sessionService: SessionService,
  ) {}

  async findQuestions(quizId: string): Promise<Question[]> {
    return await this.questionRepository.find({
      where: { quiz: { id: quizId } },
      relations: ['answers.userAnswers'],
      order: {
        createdAt: 'ASC',
        answers: { createdAt: 'ASC', id: 'ASC' },
      },
    });
  }

  async findOne(questionId: string): Promise<Question> {
    const questions = await this.questionRepository.findOne({
      where: { id: questionId },
      relations: ['answers', 'quiz'],
      order: {
        answers: { createdAt: 'ASC', id: 'ASC' },
      },
    });
    if (!questions) {
      throw new NotFoundException('Question not found');
    }
    return questions;
  }

  async getCreateFormViewData(
    quizId: string,
  ): Promise<QuestionCreateFormViewData> {
    const quiz = await this.quizService.findOne(quizId);
    return { quiz };
  }

  async getEditFormViewData(
    questionId: string,
  ): Promise<QuestionEditFormViewData> {
    const question = await this.findOne(questionId);
    const hasAttempts = question.quiz?.id
      ? await this.quizService.hasAttempts(question.quiz.id)
      : false;
    const isAttempted =
      hasAttempts && !hasMissingMultipleChoiceAnswers(question);
    return { question, isAttempted };
  }

  async getSessionQuizViewData(
    sessionId: string,
    courseId: string,
  ): Promise<QuestionSessionQuizViewData> {
    const [session, questions] = await Promise.all([
      this.sessionService.findOne(sessionId),
      this.findQuestions(sessionId),
    ]);
    return { questions, session, courseId };
  }
}
