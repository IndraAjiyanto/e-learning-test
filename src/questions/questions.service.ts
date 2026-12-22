import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Question,
  QuestionType,
  VoiceLanguage,
} from 'src/entities/question.entity';
import { Repository } from 'typeorm';
import { Session } from 'src/entities/session.entity';
import { Answer } from 'src/entities/answer.entity';
import { Quiz } from 'src/entities/quiz.entity';
import * as fs from 'fs/promises';
import * as path from 'path';

const ALLOWED_VOICE_LANGUAGES: readonly VoiceLanguage[] = [
  'id-ID',
  'en-US',
  'ja-JP',
];

@Injectable()
export class QuestionsService {
  @InjectRepository(Question)
  private readonly questionRepository: Repository<Question>;
  @InjectRepository(Session)
  private readonly sessionRepository: Repository<Session>;
  @InjectRepository(Answer)
  private readonly answerRepository: Repository<Answer>;
  @InjectRepository(Quiz)
  private readonly quizRepository: Repository<Quiz>;

  normalizeThreshold(raw?: number | string | null): number {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 75;
    return Math.min(100, Math.max(1, Math.round(parsed)));
  }

  normalizeVoiceLanguage(raw?: string | null): VoiceLanguage {
    if (raw && (ALLOWED_VOICE_LANGUAGES as readonly string[]).includes(raw)) {
      return raw as VoiceLanguage;
    }
    return 'id-ID';
  }

  async create(createQuestionDto: CreateQuestionDto) {
    const quiz = await this.quizRepository.findOne({
      where: { id: createQuestionDto.quizId },
    });
    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    const questionType: QuestionType =
      createQuestionDto.questionType === 'voice_note'
        ? 'voice_note'
        : 'multiple_choice';

    const expectedAnswerText =
      questionType === 'voice_note'
        ? (createQuestionDto.expectedAnswerText || '').trim()
        : null;

    if (questionType === 'voice_note' && !expectedAnswerText) {
      throw new BadRequestException(
        'Expected answer text is required for voice note questions.',
      );
    }

    const questions = this.questionRepository.create({
      questionText: createQuestionDto.questionText,
      questionType,
      expectedAnswerText,
      similarityThreshold: this.normalizeThreshold(
        createQuestionDto.similarityThreshold,
      ),
      voiceLanguage: this.normalizeVoiceLanguage(
        createQuestionDto.voiceLanguage,
      ),
      image: createQuestionDto.image,
      audio: createQuestionDto.audio,
      quiz: quiz,
    });
    return await this.questionRepository.save(questions);
  }

  hasMissingMultipleChoiceAnswers(
    question: Pick<Question, 'questionType'> & { answers?: Answer[] | null },
  ): boolean {
    return (
      question.questionType !== 'voice_note' &&
      (!question.answers || question.answers.length === 0)
    );
  }

  async findQuestions(quizId: string) {
    return await this.questionRepository.find({
      where: { quiz: { id: quizId } },
      relations: ['answers.userAnswers'],
      order: {
        createdAt: 'ASC',
        answers: { createdAt: 'ASC', id: 'ASC' },
      },
    });
  }

  async findOne(questionId: string) {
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

  async update(
    questionId: string,
    updateQuestionDto: UpdateQuestionDto,
    answerImages?: Array<string | null | undefined>,
    answerAudios?: Array<string | null | undefined>,
    allowTypeSwitch = false,
  ) {
    const questions = await this.findOne(questionId);
    if (!questions) {
      throw new NotFoundException('Question not found');
    }

    const previousType = questions.questionType;
    const canSwitchType =
      allowTypeSwitch || this.hasMissingMultipleChoiceAnswers(questions);
    const requestedType: QuestionType =
      updateQuestionDto.questionType === 'voice_note'
        ? 'voice_note'
        : updateQuestionDto.questionType === 'multiple_choice'
          ? 'multiple_choice'
          : previousType;

    const targetType: QuestionType =
      canSwitchType || requestedType === previousType
        ? requestedType
        : previousType;

    questions.questionText = updateQuestionDto.questionText;
    questions.questionType = targetType;
    if (updateQuestionDto.image !== undefined) {
      questions.image = updateQuestionDto.image;
    }
    if (updateQuestionDto.audio !== undefined) {
      questions.audio = updateQuestionDto.audio;
    }

    if (targetType === 'voice_note') {
      const expectedAnswerText = (
        updateQuestionDto.expectedAnswerText ??
        questions.expectedAnswerText ??
        ''
      ).trim();

      if (!expectedAnswerText) {
        throw new BadRequestException(
          'Expected answer text is required for voice note questions.',
        );
      }

      questions.expectedAnswerText = expectedAnswerText;
      if (updateQuestionDto.similarityThreshold !== undefined) {
        questions.similarityThreshold = this.normalizeThreshold(
          updateQuestionDto.similarityThreshold,
        );
      }
      if (updateQuestionDto.voiceLanguage !== undefined) {
        questions.voiceLanguage = this.normalizeVoiceLanguage(
          updateQuestionDto.voiceLanguage,
        );
      }

      if (previousType !== 'voice_note') {
        const oldAnswers = await this.answerRepository.find({
          where: { question: { id: questionId } },
        });
        if (oldAnswers.length > 0) {
          await this.answerRepository.remove(oldAnswers);
        }
      }

      return await this.questionRepository.save(questions);
    }

    const rawAnswers = updateQuestionDto.answer ?? updateQuestionDto.options;
    const answerList = Array.isArray(rawAnswers)
      ? rawAnswers
      : typeof rawAnswers === 'string'
        ? [rawAnswers]
        : [];
    const oldAnswers = await this.answerRepository.find({
      where: { question: { id: questionId } },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const correctAnswerIndex = Number(updateQuestionDto.answers ?? 0);

    // Buat baris jawaban baru apabila soal sebelumnya voice_note ATAU belum memiliki
    // baris jawaban di DB (misalnya soal voice_note yang kolom questionType-nya
    // ter-reset menjadi 'multiple_choice' akibat synchronize: true).
    if (previousType === 'voice_note' || oldAnswers.length === 0) {
      if (answerList.length === 0) {
        throw new BadRequestException('Answer options are required.');
      }
      questions.expectedAnswerText = null;
      await this.questionRepository.save(questions);

      const createdAnswers = answerList.map((text, index) =>
        this.answerRepository.create({
          answer: text,
          image: answerImages?.[index] ?? null,
          audio: answerAudios?.[index] ?? null,
          isCorrect: correctAnswerIndex === index,
          question: questions,
        }),
      );
      return await this.answerRepository.save(createdAnswers);
    }

    if (oldAnswers.length !== answerList.length) {
      if (!canSwitchType) {
        throw new BadRequestException(
          'The number of answers cannot be changed after a user has attempted this quiz',
        );
      }
      if (answerList.length === 0) {
        throw new BadRequestException('Answer options are required.');
      }
      await this.answerRepository.remove(oldAnswers);
      await this.questionRepository.save(questions);

      const recreatedAnswers = answerList.map((text, index) =>
        this.answerRepository.create({
          answer: text,
          image: answerImages?.[index] ?? oldAnswers[index]?.image ?? null,
          audio: answerAudios?.[index] ?? oldAnswers[index]?.audio ?? null,
          isCorrect: correctAnswerIndex === index,
          question: questions,
        }),
      );
      return await this.answerRepository.save(recreatedAnswers);
    }

    await this.questionRepository.save(questions);

    oldAnswers.forEach((answer, index) => {
      answer.answer = answerList[index];
      answer.isCorrect = correctAnswerIndex === index;
      if (answerImages?.[index] !== undefined) {
        answer.image = answerImages[index] ?? null;
      }
      if (answerAudios?.[index] !== undefined) {
        answer.audio = answerAudios[index] ?? null;
      }
    });

    return await this.answerRepository.save(oldAnswers);
  }

  async remove(questionId: string) {
    const questions = await this.findOne(questionId);
    const answers = await this.answerRepository.find({
      where: { question: { id: questionId } },
    });
    if (!questions) {
      throw new NotFoundException('Question not found');
    }
    if (answers && answers.length > 0) {
      await this.answerRepository.remove(answers);
    }
    await this.questionRepository.remove(questions);
  }

  async deleteFile(url: string) {
    if (!url) return;

    const publicPath = path.resolve(process.cwd(), 'public');
    const filePath = path.resolve(publicPath, url.replace(/^[/\\]+/, ''));
    if (!filePath.startsWith(`${publicPath}${path.sep}`)) {
      throw new BadRequestException('Invalid question media path');
    }

    try {
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
}
