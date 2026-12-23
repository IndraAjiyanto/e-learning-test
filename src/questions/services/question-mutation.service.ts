import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AnswersService } from 'src/answers/answers.service';
import { Answer } from 'src/entities/answer.entity';
import { Question, QuestionType } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizService } from 'src/quiz/quiz.service';
import { Repository } from 'typeorm';
import { CreateQuestionDto } from '../dto/create-question.dto';
import { UpdateQuestionDto } from '../dto/update-question.dto';
import {
  ANSWER_LETTERS,
  assertSingleMedia,
  buildQuizRedirectUrl,
  collectObsoleteUpdateMediaUrls,
  collectQuestionMediaUrls,
  collectUploadedMediaUrls,
  extractQuestionErrorMessage,
  extractQuestionMediaUpdates,
  hasMissingMultipleChoiceAnswers,
  normalizeThreshold,
  normalizeVoiceLanguage,
} from '../mappers/question.mapper';
import {
  CreateQuestionWorkflowResult,
  QuestionUpdateBody,
  QuestionUploadBody,
  RemoveQuestionWorkflowResult,
  UpdateQuestionWorkflowResult,
} from '../questions.types';
import { QuestionMediaService } from './question-media.service';
import { QuestionQueryService } from './question-query.service';

@Injectable()
export class QuestionMutationService {
  constructor(
    @InjectRepository(Question)
    private readonly questionRepository: Repository<Question>,
    @InjectRepository(Answer)
    private readonly answerRepository: Repository<Answer>,
    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,
    private readonly quizService: QuizService,
    private readonly answersService: AnswersService,
    private readonly questionQueryService: QuestionQueryService,
    private readonly questionMediaService: QuestionMediaService,
  ) {}

  async create(createQuestionDto: CreateQuestionDto): Promise<Question> {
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
      similarityThreshold: normalizeThreshold(
        createQuestionDto.similarityThreshold,
      ),
      voiceLanguage: normalizeVoiceLanguage(createQuestionDto.voiceLanguage),
      image: createQuestionDto.image,
      audio: createQuestionDto.audio,
      quiz,
    });
    return await this.questionRepository.save(questions);
  }

  async update(
    questionId: string,
    updateQuestionDto: UpdateQuestionDto,
    answerImages?: Array<string | null | undefined>,
    answerAudios?: Array<string | null | undefined>,
    allowTypeSwitch = false,
  ): Promise<Question | Answer[]> {
    const questions = await this.questionQueryService.findOne(questionId);
    if (!questions) {
      throw new NotFoundException('Question not found');
    }

    const previousType = questions.questionType;
    const canSwitchType =
      allowTypeSwitch || hasMissingMultipleChoiceAnswers(questions);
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
        questions.similarityThreshold = normalizeThreshold(
          updateQuestionDto.similarityThreshold,
        );
      }
      if (updateQuestionDto.voiceLanguage !== undefined) {
        questions.voiceLanguage = normalizeVoiceLanguage(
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

  async remove(questionId: string): Promise<void> {
    const questions = await this.questionQueryService.findOne(questionId);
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

  async createForQuiz(
    quizId: string,
    createQuestionDto: CreateQuestionDto,
    uploaded: QuestionUploadBody,
  ): Promise<CreateQuestionWorkflowResult> {
    const redirectUrl = buildQuizRedirectUrl(quizId);
    const uploadedUrls = collectUploadedMediaUrls(uploaded);
    let questionSaved = false;

    try {
      if (await this.quizService.hasAttempts(quizId)) {
        await this.questionMediaService.deleteFiles(uploadedUrls);
        return { status: 'locked', redirectUrl };
      }

      createQuestionDto.quizId = quizId;
      createQuestionDto.image = uploaded?.uploadedImageUrls?.[0];
      createQuestionDto.audio = uploaded?.uploadedAudioUrls?.[0];

      assertSingleMedia(
        createQuestionDto.image,
        createQuestionDto.audio,
        'Question',
      );

      const isVoiceNote = createQuestionDto.questionType === 'voice_note';
      const options = Array.isArray(createQuestionDto.options)
        ? createQuestionDto.options
        : [];

      if (isVoiceNote) {
        if (!createQuestionDto.expectedAnswerText?.trim()) {
          throw new BadRequestException(
            'Expected answer text is required for voice note questions.',
          );
        }
      } else {
        if (options.length === 0) {
          throw new BadRequestException('Answer options are required.');
        }
        for (let i = 0; i < options.length; i++) {
          assertSingleMedia(
            uploaded?.uploadedAnswerImageUrls?.[i],
            uploaded?.uploadedAnswerAudioUrls?.[i],
            `Answer ${ANSWER_LETTERS[i] ?? i + 1}`,
          );
        }
      }

      const question = await this.create(createQuestionDto);
      questionSaved = true;

      if (!isVoiceNote) {
        for (let i = 0; i < options.length; i++) {
          await this.answersService.create({
            questionsId: question.id,
            answer: options[i],
            image: uploaded?.uploadedAnswerImageUrls?.[i] ?? null,
            audio: uploaded?.uploadedAnswerAudioUrls?.[i] ?? null,
            is_correct: i === Number(createQuestionDto.answers),
          });
        }
      }

      return { status: 'ok', redirectUrl };
    } catch (err: unknown) {
      if (!questionSaved) {
        await this.questionMediaService.deleteFiles(uploadedUrls);
      }
      return {
        status: 'error',
        message: extractQuestionErrorMessage(err, 'Unable to create question.'),
        redirectUrl,
      };
    }
  }

  async updateForQuiz(
    questionId: string,
    quizId: string,
    updateQuestionDto: UpdateQuestionDto,
    body: QuestionUpdateBody,
  ): Promise<UpdateQuestionWorkflowResult> {
    const redirectUrl = buildQuizRedirectUrl(quizId);
    const uploadedUrls = collectUploadedMediaUrls(body);
    let updateSaved = false;

    try {
      const questions = await this.questionQueryService.findOne(questionId);
      const mediaUpdates = extractQuestionMediaUpdates(body);

      if (mediaUpdates.image !== undefined) {
        updateQuestionDto.image = mediaUpdates.image;
      }
      if (mediaUpdates.audio !== undefined) {
        updateQuestionDto.audio = mediaUpdates.audio;
      }

      const finalQuestionImage =
        updateQuestionDto.image !== undefined
          ? updateQuestionDto.image
          : questions.image;
      const finalQuestionAudio =
        updateQuestionDto.audio !== undefined
          ? updateQuestionDto.audio
          : questions.audio;
      assertSingleMedia(finalQuestionImage, finalQuestionAudio, 'Question');

      const hasAttempts = await this.quizService.hasAttempts(quizId);
      const canSwitchType =
        !hasAttempts || hasMissingMultipleChoiceAnswers(questions);
      const previousType = questions.questionType;
      const targetType =
        canSwitchType &&
        (updateQuestionDto.questionType === 'voice_note' ||
          updateQuestionDto.questionType === 'multiple_choice')
          ? updateQuestionDto.questionType
          : previousType;
      const isVoiceNote = targetType === 'voice_note';

      if (!isVoiceNote) {
        ANSWER_LETTERS.forEach((letter, index) => {
          const existingAnswer = questions.answers?.[index];
          const finalImg =
            mediaUpdates.answerImages[index] !== undefined
              ? mediaUpdates.answerImages[index]
              : existingAnswer?.image;
          const finalAud =
            mediaUpdates.answerAudios[index] !== undefined
              ? mediaUpdates.answerAudios[index]
              : existingAnswer?.audio;
          assertSingleMedia(finalImg, finalAud, `Answer ${letter}`);
        });
      }

      const obsoleteUrls = collectObsoleteUpdateMediaUrls(questions, {
        imageUpdated: updateQuestionDto.image !== undefined,
        audioUpdated: updateQuestionDto.audio !== undefined,
        isVoiceNote,
        previousType,
        answerImages: mediaUpdates.answerImages,
        answerAudios: mediaUpdates.answerAudios,
      });

      await this.update(
        questionId,
        updateQuestionDto,
        mediaUpdates.answerImages,
        mediaUpdates.answerAudios,
        canSwitchType,
      );
      updateSaved = true;

      await this.questionMediaService.deleteFiles(obsoleteUrls);

      return { status: 'ok', redirectUrl };
    } catch (error: unknown) {
      if (!updateSaved) {
        await this.questionMediaService.deleteFiles(uploadedUrls);
      }
      return {
        status: 'error',
        message: extractQuestionErrorMessage(
          error,
          'Unable to update question.',
        ),
        redirectUrl,
      };
    }
  }

  async removeForQuiz(
    questionId: string,
    quizId: string,
  ): Promise<RemoveQuestionWorkflowResult> {
    const redirectUrl = buildQuizRedirectUrl(quizId);

    try {
      if (await this.quizService.hasAttempts(quizId)) {
        return { status: 'locked', redirectUrl };
      }

      const questions = await this.questionQueryService.findOne(questionId);
      const mediaUrls = collectQuestionMediaUrls(questions);

      await this.remove(questionId);
      await this.questionMediaService.deleteFiles(mediaUrls);

      return { status: 'ok', redirectUrl };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractQuestionErrorMessage(
          error,
          'Unable to delete question.',
        ),
        redirectUrl,
      };
    }
  }
}
