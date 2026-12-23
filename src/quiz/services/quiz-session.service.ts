import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { User } from 'src/entities/user.entity';
import { UserAnswer } from 'src/entities/user_answer.entity';
import {
  buildQuizAttemptsSummary,
  buildQuizFormRedirect,
  buildQuizLockedRedirect,
  buildSavedAnswersState,
  getQuestionTypeFlags,
  sanitizeQuestionsForBrowser,
} from '../mappers/quiz.mapper';
import { QuizOverviewResult, QuizStartResult } from '../quiz.types';
import { QuizMediaService } from './quiz-media.service';
import { QuizQueryService } from './quiz-query.service';

@Injectable()
export class QuizSessionService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Question)
    private readonly questionRepository: Repository<Question>,
    @InjectRepository(UserAnswer)
    private readonly userAnswerRepository: Repository<UserAnswer>,
    private readonly quizQueryService: QuizQueryService,
    private readonly quizMediaService: QuizMediaService,
  ) {}

  async resetQuizState(
    userId: string,
    quizId?: string,
    preloadedQuiz?: Quiz,
  ): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) return;

    // Jika quizId diberikan dan user masih dalam durasi pengerjaan aktif,
    // JANGAN reset state agar sesi dan jawaban kuis user tidak hilang saat kembali/login ulang.
    if (quizId && user.quizStart && user.countdownQuiz) {
      const quiz =
        preloadedQuiz ?? (await this.quizQueryService.findOne(quizId));
      if (quiz) {
        const durationMs = (quiz.duration || 1) * 60000;
        const elapsed = Date.now() - user.countdownQuiz.getTime();
        if (elapsed < durationMs) {
          return;
        }
      }
    }

    if (user.quizStart || user.countdownQuiz) {
      user.quizStart = false;
      user.countdownQuiz = null;
      await this.userRepository.save(user);
    }
  }

  async isQuizOngoing(
    userId: string,
    quizId: string,
    preloadedQuiz?: Quiz,
  ): Promise<boolean> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user || !user.quizStart || !user.countdownQuiz) return false;

    const quiz = preloadedQuiz ?? (await this.quizQueryService.findOne(quizId));
    if (!quiz) return false;

    const durationMs = (quiz.duration || 1) * 60000;
    const elapsed = Date.now() - user.countdownQuiz.getTime();
    return elapsed < durationMs;
  }

  async clearUserAnswers(userId: string, quizId: string): Promise<void> {
    const questions = await this.questionRepository.find({
      where: { quiz: { id: quizId } },
      select: ['id'],
    });
    const ids = questions.map((q) => q.id);
    if (ids.length > 0) {
      const existingUserAnswers = await this.userAnswerRepository.find({
        where: {
          user: { id: userId },
          question: { id: In(ids) },
        },
        select: ['id', 'voiceAudioUrl'],
      });
      await this.quizMediaService.deleteQuestionMediaList(
        existingUserAnswers.map((ua) => ua.voiceAudioUrl),
      );
      await this.userAnswerRepository.delete({
        user: { id: userId },
        question: { id: In(ids) },
      });
    }
  }

  async checkStartQuestion(
    userId: string,
    quizId: string,
    preloadedQuiz?: Quiz,
  ): Promise<boolean> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('user not found');
    }

    const quiz = preloadedQuiz ?? (await this.quizQueryService.findOne(quizId));
    if (!quiz) {
      throw new NotFoundException('quiz not found');
    }

    if (user.countdownQuiz !== null && user.quizStart === true) {
      const startTime = user.countdownQuiz.getTime();
      const durationMs = (quiz.duration || 1) * 60000;
      const now = Date.now();
      const elapsed = now - startTime;

      // Jika waktu sudah lewat jauh melebihi durasi kuis (misal kuis ditinggalkan berjam-jam/berhari-hari),
      // ini adalah stale session (sesi kadaluwarsa yang ditinggalkan), BUKAN timeout saat kuis aktif.
      // Reset state kuis otomatis agar pengguna tidak terjebak timeout palsu dan tidak otomatis ter-submit 0.
      const gracePeriodMs = Math.max(durationMs, 5 * 60000);
      if (elapsed > durationMs + gracePeriodMs) {
        user.quizStart = false;
        user.countdownQuiz = null;
        await this.userRepository.save(user);
        return false;
      }

      if (elapsed >= durationMs) {
        return true;
      }
    }
    return false;
  }

  async getRemainingTime(
    userId: string,
    quizId: string,
    preloadedQuiz?: Quiz,
  ): Promise<number> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('user not found');
    }
    const quiz = preloadedQuiz ?? (await this.quizQueryService.findOne(quizId));
    if (!quiz) {
      throw new NotFoundException('quiz not found');
    }

    const durationMs = (quiz.duration || 1) * 60000;
    const now = Date.now();

    if (user.quizStart && user.countdownQuiz) {
      let startTime = user.countdownQuiz.getTime();

      // Jika waktu sudah lewat dari durasi kuis, reset menjadi sesi baru dengan waktu penuh
      if (now - startTime > durationMs) {
        startTime = now;
        user.countdownQuiz = new Date(startTime);
        await this.userRepository.save(user);
        await this.clearUserAnswers(userId, quizId);
        return (quiz.duration || 1) * 60;
      }

      const remainingMs = durationMs - (now - startTime);
      return Math.max(0, Math.ceil(remainingMs / 1000));
    } else {
      user.countdownQuiz = new Date(now);
      user.quizStart = true;

      await this.userRepository.save(user);
      await this.clearUserAnswers(userId, quizId);

      return (quiz.duration || 1) * 60;
    }
  }

  async resolveQuizOverviewPage(
    userId: string,
    quizId: string,
  ): Promise<QuizOverviewResult> {
    const quiz = await this.quizQueryService.findOne(quizId);
    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    if (quiz.weeks || quiz.syllabus) {
      const isUnlocked = await this.quizQueryService.isQuizEntityUnlocked(
        userId,
        quiz,
      );
      if (!isUnlocked) {
        return {
          status: 'locked',
          ...buildQuizLockedRedirect(quiz, userId),
        };
      }
    }

    // Bersihkan sesi kuis usang jika ada saat user mengakses halaman ikhtisar,
    // tetapi pertahankan jika user masih dalam sesi kuis aktif (belum expired).
    await this.resetQuizState(userId, quizId, quiz);

    const [isOngoing, scores, questions] = await Promise.all([
      this.isQuizOngoing(userId, quizId, quiz),
      this.quizQueryService.findUserScore(userId, quizId),
      this.quizQueryService.findQuestions(quizId),
    ]);

    const { attempts, best, passed } = buildQuizAttemptsSummary(quiz, scores);
    const { hasVoiceNote, hasMultipleChoice } = getQuestionTypeFlags(questions);

    return {
      status: 'render',
      quiz,
      scores,
      questions,
      attempts,
      best,
      isOngoing,
      passed,
      hasVoiceNote,
      hasMultipleChoice,
      questionCount: questions.length,
    };
  }

  async resolveStartQuizPage(
    userId: string,
    quizId: string,
  ): Promise<QuizStartResult> {
    const quiz = await this.quizQueryService.findOne(quizId);
    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    if (quiz.weeks || quiz.syllabus) {
      const isUnlocked = await this.quizQueryService.isQuizEntityUnlocked(
        userId,
        quiz,
      );
      if (!isUnlocked) {
        return {
          status: 'locked',
          ...buildQuizLockedRedirect(quiz, userId),
        };
      }
    }

    // Jika nilai kuis sudah memenuhi batas minimum (passed), kuis tidak boleh dikerjakan lagi
    const isPassed = await this.quizQueryService.isQuizEntityPassed(
      userId,
      quiz,
    );
    if (isPassed) {
      return {
        status: 'already_passed',
        redirectUrl: buildQuizFormRedirect(quizId),
      };
    }

    const questions = await this.quizQueryService.findQuestions(quizId);
    if (!questions || questions.length === 0) {
      return {
        status: 'unavailable',
        redirectUrl: buildQuizFormRedirect(quizId),
      };
    }

    const [check, isOngoing] = await Promise.all([
      this.checkStartQuestion(userId, quizId, quiz),
      this.isQuizOngoing(userId, quizId, quiz),
    ]);

    let remainingTime: number | undefined;
    if (!check) {
      remainingTime = await this.getRemainingTime(userId, quizId, quiz);
    }

    // Ambil jawaban tersimpan SETELAH getRemainingTime dipanggil.
    // Jika ini sesi baru / pengerjaan ulang (retake), getRemainingTime sudah membersihkan jawaban lama.
    // Jika sesi sedang berjalan (resume pengerjaan kuis), jawaban aktif saat ini tetap ada.
    const savedUserAnswers = await this.quizQueryService.findUserAnswersForQuiz(
      quizId,
      userId,
    );

    const { savedAnswers, savedVoiceAnswers } =
      buildSavedAnswersState(savedUserAnswers);
    const pertanyaan = sanitizeQuestionsForBrowser(questions);
    const { hasVoiceNote, hasMultipleChoice } = getQuestionTypeFlags(questions);

    return {
      status: 'render',
      quizId,
      quiz,
      pertanyaan,
      savedAnswers,
      savedVoiceAnswers,
      hasVoiceNote,
      hasMultipleChoice,
      isOngoing,
      check,
      ...(check ? {} : { remainingTime }),
    };
  }
}
