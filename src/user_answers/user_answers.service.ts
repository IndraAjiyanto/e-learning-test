import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CreateUserAnswerDto,
  UserAnswerDto,
} from './dto/create-user_answer.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { UserAnswer } from 'src/entities/user_answer.entity';
import { In, Repository } from 'typeorm';
import { Question } from 'src/entities/question.entity';
import { Answer } from 'src/entities/answer.entity';
import { User } from 'src/entities/user.entity';
import { Score } from 'src/entities/score.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { Session } from 'src/entities/session.entity';
import { calculateTextSimilarity } from 'src/common/utils/text-similarity.util';
import * as fs from 'fs/promises';
import * as path from 'path';

const VOICE_AUDIO_TYPES: Record<string, string[]> = {
  'audio/aac': ['.aac'],
  'audio/mp4': ['.m4a', '.mp4'],
  'audio/mpeg': ['.mp3'],
  'audio/mp3': ['.mp3'],
  'audio/ogg': ['.oga', '.ogg'],
  'audio/wav': ['.wav'],
  'audio/wave': ['.wav'],
  'audio/webm': ['.webm'],
  'audio/x-m4a': ['.m4a'],
  'audio/x-wav': ['.wav'],
};

const MAX_VOICE_BYTES = 20 * 1024 * 1024;
export const MAX_VOICE_ATTEMPTS = 3;

export interface VoiceAnswerResultDetail {
  questionId: string;
  questionText: string;
  voiceLanguage: string;
  transcriptText: string;
  expectedAnswerText: string;
  similarityScore: number;
  similarityThreshold: number;
  isCorrect: boolean;
}

@Injectable()
export class UserAnswersService {
  @InjectRepository(UserAnswer)
  private readonly userAnswerRepository: Repository<UserAnswer>;
  @InjectRepository(Question)
  private readonly questionRepository: Repository<Question>;
  @InjectRepository(Answer)
  private readonly answerRepository: Repository<Answer>;
  @InjectRepository(User)
  private readonly userRepository: Repository<User>;
  @InjectRepository(Score)
  private readonly scoreRepository: Repository<Score>;
  @InjectRepository(Quiz)
  private readonly quizRepository: Repository<Quiz>;
  @InjectRepository(WeekProgress)
  private readonly weekProgressRepository: Repository<WeekProgress>;
  @InjectRepository(Weeks)
  private readonly weeksRepository: Repository<Weeks>;
  @InjectRepository(UserCourse)
  private readonly userCourseRepository: Repository<UserCourse>;
  @InjectRepository(SessionProgress)
  private readonly sessionProgressRepository: Repository<SessionProgress>;
  @InjectRepository(Session)
  private readonly sessionRepository: Repository<Session>;

  async create(createUserAnswerDto: CreateUserAnswerDto) {
    const items = createUserAnswerDto.answerUser || [];
    if (items.length === 0) return [];

    const questionIds = Array.from(
      new Set(items.map((i) => i.questionsId).filter(Boolean)),
    );
    const userIds = Array.from(
      new Set(items.map((i) => i.userId).filter(Boolean)),
    );
    const answerIds = Array.from(
      new Set(
        items.map((i) => i.answersId).filter((id): id is string => Boolean(id)),
      ),
    );

    const [questions, users, answers] = await Promise.all([
      questionIds.length > 0
        ? this.questionRepository.findBy({ id: In(questionIds) })
        : Promise.resolve([]),
      userIds.length > 0
        ? this.userRepository.findBy({ id: In(userIds) })
        : Promise.resolve([]),
      answerIds.length > 0
        ? this.answerRepository.findBy({ id: In(answerIds) })
        : Promise.resolve([]),
    ]);

    const questionMap = new Map(questions.map((q) => [q.id, q]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    const answerMap = new Map(answers.map((a) => [a.id, a]));

    const answersToInsert: UserAnswer[] = [];
    for (const j of items) {
      const question = questionMap.get(j.questionsId);
      if (!question) {
        throw new NotFoundException(`Question id ${j.questionsId} not found`);
      }

      const user = userMap.get(j.userId);
      if (!user) {
        throw new NotFoundException(`User id ${j.userId} not found`);
      }

      const answer = j.answersId ? (answerMap.get(j.answersId) ?? null) : null;

      const userAnswer = this.userAnswerRepository.create({
        question,
        answer,
        user,
      });

      answersToInsert.push(userAnswer);
    }

    return await this.userAnswerRepository.save(answersToInsert);
  }

  async findQuestionWithQuiz(questionId: string) {
    return await this.questionRepository.findOne({
      where: { id: questionId },
      relations: ['quiz'],
    });
  }

  async searchAnswerUser(quizId: string, userId: string) {
    return await this.userAnswerRepository.find({
      where: { question: { quiz: { id: quizId } }, user: { id: userId } },
      relations: ['answer', 'user', 'question'],
    });
  }

  async createAnswer(userAnswerDto: UserAnswerDto) {
    const userIsAnswered = await this.userAnswerRepository.findOne({
      where: {
        user: { id: userAnswerDto.userId },
        question: { id: userAnswerDto.questionsId },
      },
    });

    if (userIsAnswered) {
      if (userAnswerDto.answersId !== null) {
        const answers = await this.answerRepository.findOne({
          where: { id: userAnswerDto.answersId },
        });
        userIsAnswered.answer = answers;
        await this.userAnswerRepository.save(userIsAnswered);
      }
    } else {
      const questions = await this.questionRepository.findOne({
        where: { id: userAnswerDto.questionsId },
      });

      if (!questions) {
        throw new NotFoundException('Question not found');
      }

      const user = await this.userRepository.findOne({
        where: { id: userAnswerDto.userId },
      });

      if (!user) {
        throw new NotFoundException('User not found');
      }
      const answers = userAnswerDto.answersId
        ? await this.answerRepository.findOne({
            where: { id: userAnswerDto.answersId },
          })
        : null;

      const userAnswerEntry = this.userAnswerRepository.create({
        question: questions,
        answer: answers,
        user,
      });

      await this.userAnswerRepository.save(userAnswerEntry);
    }
  }

  async saveVoiceAnswer(
    userId: string,
    questionId: string,
    transcriptText: string,
    file?: Express.Multer.File,
  ) {
    const question = await this.questionRepository.findOne({
      where: { id: questionId },
      relations: ['quiz'],
    });
    if (!question) {
      throw new NotFoundException('Question not found');
    }
    if (question.questionType !== 'voice_note') {
      throw new BadRequestException(
        'This question does not accept voice note answers.',
      );
    }

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const cleanedTranscript = (transcriptText || '').trim();
    if (!cleanedTranscript) {
      throw new BadRequestException(
        'Tidak ada suara atau teks yang terdeteksi. Silakan rekam ulang dengan jelas.',
      );
    }

    const existing = await this.userAnswerRepository.findOne({
      where: {
        user: { id: userId },
        question: { id: questionId },
      },
    });

    const currentAttempts = existing?.voiceAttemptCount ?? 0;
    if (currentAttempts >= MAX_VOICE_ATTEMPTS) {
      throw new BadRequestException(
        `Batas maksimal ${MAX_VOICE_ATTEMPTS} kali percobaan voice note untuk soal ini telah tercapai.`,
      );
    }

    let voiceAudioUrl = existing?.voiceAudioUrl ?? null;

    if (file) {
      this.validateVoiceAudioFile(file);
      const newUrl = await this.saveVoiceAudioFile(file);
      if (voiceAudioUrl && voiceAudioUrl !== newUrl) {
        await this.deleteVoiceAudioFile(voiceAudioUrl);
      }
      voiceAudioUrl = newUrl;
    } else if (!voiceAudioUrl) {
      throw new BadRequestException('Voice note audio file is required.');
    }

    const similarityScore = calculateTextSimilarity(
      cleanedTranscript,
      question.expectedAnswerText || '',
      question.voiceLanguage || 'id-ID',
    );
    const threshold = question.similarityThreshold ?? 75;
    const isCorrect =
      cleanedTranscript.length > 0 && similarityScore >= threshold;
    const nextAttemptCount = currentAttempts + 1;

    if (existing) {
      existing.answer = null;
      existing.voiceAudioUrl = voiceAudioUrl;
      existing.transcriptText = cleanedTranscript;
      existing.similarityScore = similarityScore;
      existing.isCorrect = isCorrect;
      existing.voiceAttemptCount = nextAttemptCount;
      await this.userAnswerRepository.save(existing);
    } else {
      const entry = this.userAnswerRepository.create({
        question,
        answer: null,
        user,
        voiceAudioUrl,
        transcriptText: cleanedTranscript,
        similarityScore,
        isCorrect,
        voiceAttemptCount: nextAttemptCount,
      });
      await this.userAnswerRepository.save(entry);
    }

    return {
      voiceAudioUrl,
      transcriptText: cleanedTranscript,
      similarityScore,
      similarityThreshold: threshold,
      isCorrect,
      attemptCount: nextAttemptCount,
      maxAttempts: MAX_VOICE_ATTEMPTS,
    };
  }

  private validateVoiceAudioFile(file: Express.Multer.File): void {
    const mimeType = (file.mimetype || '')
      .split(';', 1)[0]
      .trim()
      .toLowerCase();
    const allowedExts = VOICE_AUDIO_TYPES[mimeType];
    const ext = path.extname(file.originalname || '').toLowerCase();

    if (!allowedExts || !allowedExts.includes(ext)) {
      throw new BadRequestException(
        'Invalid voice note format. Upload MP3, WAV, OGG, M4A, AAC, or WEBM audio.',
      );
    }
    if (!file.size || file.size <= 0) {
      throw new BadRequestException('Voice note audio file is empty.');
    }
    if (file.size > MAX_VOICE_BYTES) {
      throw new BadRequestException(
        'Voice note file is too large. Maximum size is 20 MB.',
      );
    }
  }

  private async saveVoiceAudioFile(file: Express.Multer.File): Promise<string> {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.webm';
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 15)}${ext}`;
    const folder = 'user_quiz_voice';
    const uploadDir = path.join(process.cwd(), 'public', 'asset', folder);

    await fs.mkdir(uploadDir, { recursive: true });
    await fs.writeFile(path.join(uploadDir, filename), file.buffer);
    return `/asset/${folder}/${filename}`;
  }

  private async deleteVoiceAudioFile(url?: string | null): Promise<void> {
    if (!url || !url.startsWith('/asset/user_quiz_voice/')) {
      return;
    }

    const publicPath = path.resolve(process.cwd(), 'public');
    const filePath = path.resolve(publicPath, url.replace(/^[/\\]+/, ''));
    if (!filePath.startsWith(`${publicPath}${path.sep}`)) {
      return;
    }

    try {
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  async createScore(UserAnswer: UserAnswer[], quizId: string, userId: string) {
    const questions = await this.questionRepository.find({
      where: { quiz: { id: quizId } },
      order: { id: 'ASC' },
    });

    const uaByQuestionId = new Map<string, UserAnswer>();
    for (const ua of UserAnswer) {
      if (ua.question?.id) {
        uaByQuestionId.set(ua.question.id, ua);
      }
    }

    const answerIds = UserAnswer.map((j) => j.answer?.id).filter(
      (id): id is string => id !== undefined && id !== null,
    );
    const selectedAnswers =
      answerIds.length > 0
        ? await this.answerRepository.findBy({ id: In(answerIds) })
        : [];
    const correctAnswerIdSet = new Set(
      selectedAnswers.filter((a) => a.isCorrect).map((a) => a.id),
    );

    let correctCount = 0;
    const voiceDetails: VoiceAnswerResultDetail[] = [];

    for (const q of questions) {
      const ua = uaByQuestionId.get(q.id);
      if (q.questionType === 'voice_note') {
        const transcript = (ua?.transcriptText || '').trim();
        const expected = q.expectedAnswerText || '';
        const threshold = q.similarityThreshold ?? 75;
        const language = q.voiceLanguage || 'id-ID';
        const similarityScore = calculateTextSimilarity(
          transcript,
          expected,
          language,
        );
        const isCorrect = transcript.length > 0 && similarityScore >= threshold;

        if (isCorrect) {
          correctCount++;
        }

        voiceDetails.push({
          questionId: q.id,
          questionText: q.questionText,
          voiceLanguage: language,
          transcriptText: transcript,
          expectedAnswerText: expected,
          similarityScore,
          similarityThreshold: threshold,
          isCorrect,
        });
      } else {
        const ansId = ua?.answer?.id;
        if (ansId && correctAnswerIdSet.has(ansId)) {
          correctCount++;
        }
      }
    }

    const totalQuestions = questions.length;
    const scores =
      totalQuestions > 0
        ? Math.round((correctCount / totalQuestions) * 100)
        : 0;

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('user not found');
    }

    const quiz = await this.quizRepository.findOne({
      where: { id: quizId },
      relations: ['weeks', 'syllabus', 'syllabus.course'],
    });

    if (!quiz) {
      throw new NotFoundException('quiz not found');
    }

    if (UserAnswer.length > 0) {
      if (scores >= quiz.minScore && quiz.weeks) {
        await this.weekProgress(quiz.weeks.id, userId);
        await this.updateWeekProgress(quiz.weeks.id, userId);
      }

      // Syllabus final selesai → tandai user_courses.progress = true.
      if (
        scores >= quiz.minScore &&
        quiz.syllabus?.isFinal &&
        quiz.syllabus.course
      ) {
        const existingUserCourse = await this.userCourseRepository.findOne({
          where: {
            course: { id: quiz.syllabus.course.id },
            user: { id: userId },
          },
        });
        if (existingUserCourse && !existingUserCourse.progress) {
          await this.userCourseRepository.save({
            id: existingUserCourse.id,
            progress: true,
          });
        }
      }
    }

    user.quizStart = false;
    user.countdownQuiz = null;
    await this.userRepository.save(user);

    await this.scoreRepository.save({
      user: user,
      quiz: quiz,
      score: UserAnswer.length === 0 ? 0 : scores,
      details: voiceDetails.length > 0 ? JSON.stringify(voiceDetails) : null,
    });

    // Bersihkan jawaban kuis di database setelah dinilai agar tidak tertinggal saat retake
    await this.deleteAnswerUser(userId, quizId);
  }

  async updateWeekProgress(weeksId: string, userId: string) {
    let weekProgresses = await this.weekProgressRepository.findOne({
      where: { week: { id: weeksId }, user: { id: userId } },
    });
    if (!weekProgresses) {
      weekProgresses = this.weekProgressRepository.create({
        week: { id: weeksId },
        user: { id: userId },
        process: true,
        quiz: true,
      });
    } else {
      weekProgresses.quiz = true;
    }

    await this.weekProgressRepository.save(weekProgresses);

    return weekProgresses;
  }

  async weekProgress(weeksId: string, userId: string) {
    const currentWeek = await this.weeksRepository.findOne({
      where: { id: weeksId },
      relations: ['course'],
    });
    if (!currentWeek) {
      throw new NotFoundException('Week not found');
    } else if (currentWeek.isFinal === true) {
      const existingUserCourse = await this.userCourseRepository.findOne({
        where: {
          course: { id: currentWeek.course.id },
          user: { id: userId },
        },
      });
      if (existingUserCourse) {
        await this.userCourseRepository.save({
          id: existingUserCourse.id,
          course: { id: currentWeek.course.id },
          user: { id: userId },
          progress: true,
          quiz: true,
        });
      } else {
        await this.userCourseRepository.save({
          course: { id: currentWeek.course.id },
          user: { id: userId },
          progress: true,
          quiz: true,
        });
      }
    } else {
      const weeks = await this.weeksRepository.findOne({
        where: {
          weekNumber: currentWeek.weekNumber + 1,
          course: { id: currentWeek.course.id },
        },
        relations: ['session'],
      });
      if (weeks) {
        if (weeks.session.length > 0) {
          const firstSession = await this.sessionRepository.findOne({
            where: { weeks: { id: weeks.id }, sessionOrder: 1 },
          });
          if (firstSession) {
            const existingSessionProgress =
              await this.sessionProgressRepository.findOne({
                where: {
                  session: { id: firstSession.id },
                  user: { id: userId },
                },
              });
            if (existingSessionProgress) {
              await this.sessionProgressRepository.save({
                id: existingSessionProgress.id,
                user: { id: userId },
                session: firstSession,
                logbook: false,
                isAttended: true,
              });
            } else {
              await this.sessionProgressRepository.save({
                user: { id: userId },
                session: firstSession,
                logbook: false,
                isAttended: true,
              });
            }
          }
        }
        const existingProgress = await this.weekProgressRepository.findOne({
          where: { week: { id: weeks.id }, user: { id: userId } },
        });
        if (existingProgress) {
          await this.weekProgressRepository.update(existingProgress.id, {
            process: true,
          });
        } else {
          await this.weekProgressRepository.save({
            week: weeks,
            user: { id: userId },
            process: true,
            quiz: false,
          });
        }
      }
    }
  }

  async findByUserAndQuestion(userId: string, questionId: string) {
    return await this.userAnswerRepository.find({
      where: { user: { id: userId }, question: { id: questionId } },
      relations: ['answer'],
    });
  }

  async findAnswersByUser(userId: string) {
    return await this.userAnswerRepository.find({
      where: { user: { id: userId } },
      relations: ['answer'],
    });
  }

  async calculateScore(weeksId: string, userId: string) {
    const answers = await this.userAnswerRepository.find({
      where: { question: { quiz: { id: weeksId } }, user: { id: userId } },
      relations: ['answer', 'question'],
    });

    const totalQuestions = answers.length;
    if (totalQuestions === 0) return 0;
    const scorePerQuestion = 100 / totalQuestions;

    const totalScore = answers.reduce((sum, j) => {
      if (j.question?.questionType === 'voice_note') {
        return j.isCorrect ? sum + scorePerQuestion : sum;
      }
      if (j.answer !== null && j.answer.isCorrect) {
        return sum + scorePerQuestion;
      }
      return sum;
    }, 0);

    return totalScore;
  }

  async deleteAnswerUser(userId: string, quizId: string) {
    const questions = await this.questionRepository.find({
      where: { quiz: { id: quizId } },
      select: ['id'],
    });

    const ids = questions.map((p) => p.id);
    if (ids.length === 0) return;

    const existingAnswers = await this.userAnswerRepository.find({
      where: { user: { id: userId }, question: { id: In(ids) } },
      select: ['id', 'voiceAudioUrl'],
    });

    await Promise.all(
      existingAnswers
        .map((ua) => ua.voiceAudioUrl)
        .filter((url): url is string => Boolean(url))
        .map((url) => this.deleteVoiceAudioFile(url)),
    );

    await this.userAnswerRepository.delete({
      user: { id: userId },
      question: { id: In(ids) },
    });
  }

  async resetQuizState(userId: string) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) return;
    user.quizStart = false;
    user.countdownQuiz = null;
    await this.userRepository.save(user);
  }
}
