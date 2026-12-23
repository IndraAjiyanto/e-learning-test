import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Answer } from 'src/entities/answer.entity';
import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Score } from 'src/entities/score.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { User } from 'src/entities/user.entity';
import { UserAnswer } from 'src/entities/user_answer.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { CreateQuizDto, validateQuizMinScore } from '../dto/create-quiz.dto';
import { UpdateQuizDto } from '../dto/update-quiz.dto';
import {
  buildQuizDetailRedirect,
  buildQuizWeekRedirect,
  extractQuizErrorMessage,
} from '../mappers/quiz.mapper';
import { QuizMutationResult } from '../quiz.types';
import { QuizMediaService } from './quiz-media.service';
import { QuizQueryService } from './quiz-query.service';

@Injectable()
export class QuizMutationService {
  constructor(
    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,
    @InjectRepository(Weeks)
    private readonly weeksRepository: Repository<Weeks>,
    @InjectRepository(QuizProgress)
    private readonly progresQuizRepository: Repository<QuizProgress>,
    @InjectRepository(SessionProgress)
    private readonly sessionProgressRepository: Repository<SessionProgress>,
    private readonly quizQueryService: QuizQueryService,
    private readonly quizMediaService: QuizMediaService,
  ) {}

  async create(createQuizDto: CreateQuizDto): Promise<void> {
    const minScore = validateQuizMinScore(createQuizDto.minScore);
    const weeks = await this.weeksRepository.findOne({
      where: { id: createQuizDto.weeksId },
      relations: ['session'],
    });
    if (!weeks) {
      throw new Error('Weeks not found');
    }
    const quiz = this.quizRepository.create({
      ...createQuizDto,
      minScore,
      weeks: weeks,
    });
    const newQuiz = await this.quizRepository.save(quiz);
    const lastSessionProgress = await this.sessionProgressRepository.find({
      where: {
        session: { isFinal: true, weeks: { id: weeks.id } },
        isAttended: true,
        logbook: true,
      },
      relations: ['user'],
    });

    if (lastSessionProgress.length > 0) {
      const userMap = new Map<string, User>();
      for (const progres of lastSessionProgress) {
        if (progres.user?.id && !userMap.has(progres.user.id)) {
          userMap.set(progres.user.id, progres.user);
        }
      }
      const uniqueUserIds = Array.from(userMap.keys());

      if (uniqueUserIds.length > 0) {
        const existingProgressList = await this.progresQuizRepository.find({
          where: {
            quiz: { id: newQuiz.id },
            user: { id: In(uniqueUserIds) },
          },
          relations: ['user'],
        });
        const existingMap = new Map(
          existingProgressList.map((ep) => [ep.user.id, ep]),
        );

        const progressToSave = uniqueUserIds.map((uid) => {
          const existing = existingMap.get(uid);
          if (existing) {
            existing.process = true;
            return existing;
          }
          return this.progresQuizRepository.create({
            quiz: newQuiz,
            user: userMap.get(uid)!,
            process: true,
          });
        });

        for (let i = 0; i < progressToSave.length; i += 100) {
          await this.progresQuizRepository.save(
            progressToSave.slice(i, i + 100),
          );
        }
      }
    }
  }

  async update(quizId: string, updateQuizDto: UpdateQuizDto): Promise<Quiz> {
    if (updateQuizDto.minScore !== undefined) {
      updateQuizDto.minScore = validateQuizMinScore(updateQuizDto.minScore);
    }

    const quiz = await this.quizQueryService.findOne(quizId);
    if (!quiz) {
      throw new NotFoundException('quiz not found');
    }

    Object.assign(quiz, updateQuizDto);
    return await this.quizRepository.save(quiz);
  }

  async remove(quizId: string): Promise<void> {
    const quiz = await this.quizQueryService.findOne(quizId);
    if (!quiz) {
      throw new NotFoundException('quiz not found');
    }

    if (await this.quizQueryService.hasAttempts(quizId)) {
      throw new ForbiddenException(
        'Quiz cannot be deleted because it has already been attempted by a user',
      );
    }
    // Hapus manual berurutan dalam transaksi: FK di DB tidak punya
    // ON DELETE CASCADE (skema lama, synchronize:false), dan
    // repository.remove() hanya cascade ke relasi yang ter-load.
    // Tanpa ini, hapus quiz yang sudah ada questions/scores-nya -> 500.
    const mediaToDelete = await this.quizRepository.manager.transaction(
      async (em) => {
        const questions = await em.find(Question, {
          where: { quiz: { id: quizId } },
          select: ['id', 'image', 'audio'],
        });
        const questionIds = questions.map((q) => q.id);
        const answerImages =
          questionIds.length > 0
            ? await em.find(Answer, {
                where: { question: { id: In(questionIds) } },
                select: ['image', 'audio'],
              })
            : [];
        const userVoiceAudios =
          questionIds.length > 0
            ? await em.find(UserAnswer, {
                where: { question: { id: In(questionIds) } },
                select: ['voiceAudioUrl'],
              })
            : [];
        if (questionIds.length > 0) {
          await em.delete(UserAnswer, {
            question: { id: In(questionIds) },
          });
          await em.delete(Answer, { question: { id: In(questionIds) } });
          await em.delete(Question, { id: In(questionIds) });
        }
        await em.delete(Score, { quiz: { id: quizId } });
        await em.delete(QuizProgress, { quiz: { id: quizId } });
        await em.delete(Quiz, { id: quizId });
        return [
          ...questions.flatMap((question) => [question.image, question.audio]),
          ...answerImages.flatMap((answer) => [answer.image, answer.audio]),
          ...userVoiceAudios.map((ua) => ua.voiceAudioUrl),
        ];
      },
    );

    await this.quizMediaService.deleteQuestionMediaList(mediaToDelete);
  }

  async createForWeek(
    weeksId: string,
    createQuizDto: CreateQuizDto,
  ): Promise<QuizMutationResult> {
    const redirectUrl = buildQuizWeekRedirect(weeksId);
    try {
      createQuizDto.weeksId = weeksId;
      await this.create(createQuizDto);
      return { status: 'ok', redirectUrl };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractQuizErrorMessage(error, 'Unable to create quiz.'),
        redirectUrl,
      };
    }
  }

  async updateQuiz(
    quizId: string,
    updateQuizDto: UpdateQuizDto,
  ): Promise<QuizMutationResult> {
    try {
      const updatedQuiz = await this.update(quizId, updateQuizDto);
      return {
        status: 'ok',
        redirectUrl: buildQuizDetailRedirect(updatedQuiz, quizId),
      };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractQuizErrorMessage(error, 'Unable to update quiz.'),
        redirectUrl: buildQuizDetailRedirect(null, quizId),
      };
    }
  }

  async removeForWeek(
    quizId: string,
    weeksId: string,
  ): Promise<QuizMutationResult> {
    const redirectUrl = buildQuizWeekRedirect(weeksId);
    try {
      await this.remove(quizId);
      return { status: 'ok', redirectUrl };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractQuizErrorMessage(error, 'Unable to delete quiz.'),
        redirectUrl,
      };
    }
  }
}
