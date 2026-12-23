import { Injectable } from '@nestjs/common';
import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Score } from 'src/entities/score.entity';
import { UserAnswer } from 'src/entities/user_answer.entity';
import { CreateQuizDto } from './dto/create-quiz.dto';
import { UpdateQuizDto } from './dto/update-quiz.dto';
import {
  QuizAdminDetailResult,
  QuizMutationResult,
  QuizOverviewResult,
  QuizStartResult,
} from './quiz.types';
import { QuizMutationService } from './services/quiz-mutation.service';
import { QuizQueryService } from './services/quiz-query.service';
import { QuizSessionService } from './services/quiz-session.service';

@Injectable()
export class QuizService {
  constructor(
    private readonly quizQueryService: QuizQueryService,
    private readonly quizSessionService: QuizSessionService,
    private readonly quizMutationService: QuizMutationService,
  ) {}

  async create(createQuizDto: CreateQuizDto): Promise<void> {
    return await this.quizMutationService.create(createQuizDto);
  }

  async countScores(quizId: string): Promise<number> {
    return await this.quizQueryService.countScores(quizId);
  }

  async findScore(quizId: string): Promise<Score[]> {
    return await this.quizQueryService.findScore(quizId);
  }

  async findOne(quizId: string): Promise<Quiz | null> {
    return await this.quizQueryService.findOne(quizId);
  }

  async resetQuizState(userId: string, quizId?: string): Promise<void> {
    return await this.quizSessionService.resetQuizState(userId, quizId);
  }

  async isQuizOngoing(userId: string, quizId: string): Promise<boolean> {
    return await this.quizSessionService.isQuizOngoing(userId, quizId);
  }

  async findUserAnswersForQuiz(
    quizId: string,
    userId: string,
  ): Promise<UserAnswer[]> {
    return await this.quizQueryService.findUserAnswersForQuiz(quizId, userId);
  }

  async clearUserAnswers(userId: string, quizId: string): Promise<void> {
    return await this.quizSessionService.clearUserAnswers(userId, quizId);
  }

  async checkStartQuestion(userId: string, quizId: string): Promise<boolean> {
    return await this.quizSessionService.checkStartQuestion(userId, quizId);
  }

  async findUserScore(userId: string, quizId: string): Promise<Score[]> {
    return await this.quizQueryService.findUserScore(userId, quizId);
  }

  async isQuizPassed(userId: string, quizId: string): Promise<boolean> {
    return await this.quizQueryService.isQuizPassed(userId, quizId);
  }

  async getRemainingTime(userId: string, quizId: string): Promise<number> {
    return await this.quizSessionService.getRemainingTime(userId, quizId);
  }

  async findQuestions(quizId: string): Promise<Question[]> {
    return await this.quizQueryService.findQuestions(quizId);
  }

  async update(quizId: string, updateQuizDto: UpdateQuizDto): Promise<Quiz> {
    return await this.quizMutationService.update(quizId, updateQuizDto);
  }

  /**
   * Apakah sudah ada user yang mengerjakan quiz ini. Begitu ada satu skor,
   * soal dan pengaturan quiz dikunci - mengubahnya akan membuat hasil yang
   * sudah tercatat tidak lagi cocok dengan soalnya.
   */
  async hasAttempts(quizId: string): Promise<boolean> {
    return await this.quizQueryService.hasAttempts(quizId);
  }

  async isQuizUnlocked(userId: string, quizId: string): Promise<boolean> {
    return await this.quizQueryService.isQuizUnlocked(userId, quizId);
  }

  async remove(quizId: string): Promise<void> {
    return await this.quizMutationService.remove(quizId);
  }

  async resolveAdminDetailPage(quizId: string): Promise<QuizAdminDetailResult> {
    return await this.quizQueryService.resolveAdminDetailPage(quizId);
  }

  async resolveQuizOverviewPage(
    userId: string,
    quizId: string,
  ): Promise<QuizOverviewResult> {
    return await this.quizSessionService.resolveQuizOverviewPage(
      userId,
      quizId,
    );
  }

  async resolveStartQuizPage(
    userId: string,
    quizId: string,
  ): Promise<QuizStartResult> {
    return await this.quizSessionService.resolveStartQuizPage(userId, quizId);
  }

  async createForWeek(
    weeksId: string,
    createQuizDto: CreateQuizDto,
  ): Promise<QuizMutationResult> {
    return await this.quizMutationService.createForWeek(weeksId, createQuizDto);
  }

  async updateQuiz(
    quizId: string,
    updateQuizDto: UpdateQuizDto,
  ): Promise<QuizMutationResult> {
    return await this.quizMutationService.updateQuiz(quizId, updateQuizDto);
  }

  async removeForWeek(
    quizId: string,
    weeksId: string,
  ): Promise<QuizMutationResult> {
    return await this.quizMutationService.removeForWeek(quizId, weeksId);
  }
}
