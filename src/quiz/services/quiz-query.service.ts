import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Score } from 'src/entities/score.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { User } from 'src/entities/user.entity';
import { UserAnswer } from 'src/entities/user_answer.entity';
import {
  buildSyllabusQuizDetailRedirect,
  isSyllabusQuizUnlocked,
} from '../mappers/quiz.mapper';
import { QuizAdminDetailResult } from '../quiz.types';

@Injectable()
export class QuizQueryService {
  constructor(
    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,
    @InjectRepository(Score)
    private readonly scoreRepository: Repository<Score>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Question)
    private readonly questionRepository: Repository<Question>,
    @InjectRepository(QuizProgress)
    private readonly progresQuizRepository: Repository<QuizProgress>,
    @InjectRepository(UserAnswer)
    private readonly userAnswerRepository: Repository<UserAnswer>,
  ) {}

  async countScores(quizId: string): Promise<number> {
    return await this.scoreRepository.count({
      where: { quiz: { id: quizId } },
    });
  }

  async findScore(quizId: string): Promise<Score[]> {
    return await this.scoreRepository.find({
      where: { quiz: { id: quizId } },
      relations: ['user'],
      select: {
        id: true,
        score: true,
        createdAt: true,
        user: {
          id: true,
          username: true,
          email: true,
        },
      },
    });
  }

  async findOne(quizId: string): Promise<Quiz | null> {
    return await this.quizRepository.findOne({
      where: { id: quizId },
      relations: ['weeks', 'weeks.course', 'syllabus', 'syllabus.course'],
    });
  }

  async findUserAnswersForQuiz(
    quizId: string,
    userId: string,
  ): Promise<UserAnswer[]> {
    return await this.userAnswerRepository.find({
      where: {
        question: { quiz: { id: quizId } },
        user: { id: userId },
      },
      relations: ['answer', 'question'],
    });
  }

  async findUserScore(userId: string, quizId: string): Promise<Score[]> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('user not found');
    }
    return await this.scoreRepository.find({
      where: { user: { id: userId }, quiz: { id: quizId } },
    });
  }

  async isQuizPassed(userId: string, quizId: string): Promise<boolean> {
    const quiz = await this.findOne(quizId);
    if (!quiz) return false;
    return await this.isQuizEntityPassed(userId, quiz);
  }

  async isQuizEntityPassed(userId: string, quiz: Quiz): Promise<boolean> {
    const scores = await this.findUserScore(userId, quiz.id);
    const minScore = quiz.minScore ?? 0;
    return scores.some((s) => s.score >= minScore);
  }

  async findQuestions(quizId: string): Promise<Question[]> {
    return await this.questionRepository.find({
      where: {
        quiz: { id: quizId },
      },
      relations: {
        answers: true,
        quiz: true,
      },
      order: {
        id: 'ASC',
        answers: {
          id: 'ASC',
        },
      },
    });
  }

  /**
   * Apakah sudah ada user yang mengerjakan quiz ini. Begitu ada satu skor,
   * soal dan pengaturan quiz dikunci - mengubahnya akan membuat hasil yang
   * sudah tercatat tidak lagi cocok dengan soalnya.
   */
  async hasAttempts(quizId: string): Promise<boolean> {
    if (!quizId) return false;
    const count = await this.scoreRepository.count({
      where: { quiz: { id: quizId } },
    });
    return count > 0;
  }

  async isQuizUnlocked(userId: string, quizId: string): Promise<boolean> {
    const quiz = await this.findOne(quizId);
    if (!quiz) return false;
    return await this.isQuizEntityUnlocked(userId, quiz);
  }

  async isQuizEntityUnlocked(userId: string, quiz: Quiz): Promise<boolean> {
    if (quiz.syllabus && quiz.syllabus.course) {
      const syllabuses = await this.quizRepository.manager
        .getRepository(Syllabus)
        .find({
          where: { course: { id: quiz.syllabus.course.id } },
          order: { syllabusNumber: 'ASC', createdAt: 'ASC' },
          relations: ['quiz'],
        });

      const quizIds = syllabuses
        .flatMap((s) => s.quiz || [])
        .map((q) => q.id)
        .filter(Boolean);

      let userScores: Score[] = [];
      if (quizIds.length > 0) {
        userScores = await this.scoreRepository
          .createQueryBuilder('score')
          .innerJoinAndSelect('score.quiz', 'quiz')
          .innerJoin('score.user', 'user')
          .where('quiz.id IN (:...quizIds)', { quizIds })
          .andWhere('user.id = :userId', { userId })
          .getMany();
      }

      return isSyllabusQuizUnlocked(syllabuses, userScores, quiz.id);
    }

    const quizProgress = await this.progresQuizRepository.findOne({
      where: {
        quiz: { id: quiz.id },
        user: { id: userId },
        process: true,
      },
    });
    return !!quizProgress;
  }

  async resolveAdminDetailPage(quizId: string): Promise<QuizAdminDetailResult> {
    const quiz = await this.findOne(quizId);
    if (quiz?.syllabus) {
      return {
        status: 'redirect_syllabus',
        redirectUrl: buildSyllabusQuizDetailRedirect(quiz.id),
      };
    }

    const [scoreCount, questions] = await Promise.all([
      this.countScores(quizId),
      this.findQuestions(quizId),
    ]);

    return {
      status: 'render',
      quiz,
      questions,
      isAttempted: scoreCount > 0,
    };
  }
}
