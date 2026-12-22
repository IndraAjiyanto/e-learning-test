import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { QuestionsService } from './questions.service';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { Request, Response } from 'express';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { QuizService } from 'src/quiz/quiz.service';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { QuestionMediaInterceptor } from './interceptors/question-media.interceptor';
import { SessionService } from 'src/sessions/session.service';
import { AnswersService } from 'src/answers/answers.service';
import { UserAnswersService } from 'src/user_answers/user_answers.service';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
@UseGuards(AuthenticatedGuard)
@Controller('question')
export class QuestionsController {
  constructor(
    private readonly questionsService: QuestionsService,
    private readonly sessionService: SessionService,
    private readonly quizService: QuizService,
    private readonly answersService: AnswersService,
    private readonly userAnswersService: UserAnswersService,
  ) {}

  private assertSingleMedia(
    image: string | null | undefined,
    audio: string | null | undefined,
    targetLabel: string,
  ): void {
    if (image && audio) {
      throw new BadRequestException(
        `${targetLabel} can only have one type of media: an image or a voice note.`,
      );
    }
  }

  @Roles('admin', 'super_admin')
  @Post(':quizId')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'image', maxCount: 1 },
        { name: 'audio', maxCount: 1 },
        { name: 'answerImageA', maxCount: 1 },
        { name: 'answerImageB', maxCount: 1 },
        { name: 'answerImageC', maxCount: 1 },
        { name: 'answerImageD', maxCount: 1 },
        { name: 'answerAudioA', maxCount: 1 },
        { name: 'answerAudioB', maxCount: 1 },
        { name: 'answerAudioC', maxCount: 1 },
        { name: 'answerAudioD', maxCount: 1 },
      ],
      multerConfigMemoryOnly,
    ),
    QuestionMediaInterceptor,
  )
  async create(
    @Res() res: Response,
    @Req() req: Request,
    @Body() createQuestionDto: CreateQuestionDto,
    @Param('quizId') quizId: string,
  ) {
    let questionSaved = false;
    try {
      if (await this.quizService.hasAttempts(quizId)) {
        const uploaded = req.body as {
          uploadedImageUrls?: string[];
          uploadedAudioUrls?: string[];
          uploadedAnswerImageUrls?: Array<string | null>;
          uploadedAnswerAudioUrls?: Array<string | null>;
        };
        await Promise.all(
          [
            ...(uploaded.uploadedImageUrls || []),
            ...(uploaded.uploadedAudioUrls || []),
            ...(uploaded.uploadedAnswerImageUrls || []).filter(
              (url): url is string => Boolean(url),
            ),
            ...(uploaded.uploadedAnswerAudioUrls || []).filter(
              (url): url is string => Boolean(url),
            ),
          ].map((url) => this.questionsService.deleteFile(url)),
        );
        flashToastError(
          req,
          'Cannot Add Question',
          'Quiz cannot be edited because it has already been attempted by a user.',
        );
        return res.redirect(`/quiz/${quizId}`);
      }
      createQuestionDto.quizId = quizId;
      const uploaded = req.body as {
        uploadedImageUrls?: string[];
        uploadedAudioUrls?: string[];
        uploadedAnswerImageUrls?: Array<string | null>;
        uploadedAnswerAudioUrls?: Array<string | null>;
      };
      createQuestionDto.image = uploaded.uploadedImageUrls?.[0];
      createQuestionDto.audio = uploaded.uploadedAudioUrls?.[0];

      this.assertSingleMedia(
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
          this.assertSingleMedia(
            uploaded.uploadedAnswerImageUrls?.[i],
            uploaded.uploadedAnswerAudioUrls?.[i],
            `Answer ${['A', 'B', 'C', 'D'][i] ?? i + 1}`,
          );
        }
      }

      const questions = await this.questionsService.create(createQuestionDto);
      questionSaved = true;

      if (!isVoiceNote) {
        for (let i = 0; i < options.length; i++) {
          await this.answersService.create({
            questionsId: questions['id'],
            answer: options[i],
            image: uploaded.uploadedAnswerImageUrls?.[i] ?? null,
            audio: uploaded.uploadedAnswerAudioUrls?.[i] ?? null,
            is_correct: i === Number(createQuestionDto.answers),
          });
        }
      }

      flashToast(
        req,
        'Question Created',
        'The new question has been added to this quiz.',
      );
      return res.redirect(`/quiz/${quizId}`);
    } catch (err: unknown) {
      const uploaded = req.body as {
        uploadedImageUrls?: string[];
        uploadedAudioUrls?: string[];
        uploadedAnswerImageUrls?: Array<string | null>;
        uploadedAnswerAudioUrls?: Array<string | null>;
      };
      if (!questionSaved) {
        await Promise.all(
          [
            ...(uploaded.uploadedImageUrls || []),
            ...(uploaded.uploadedAudioUrls || []),
            ...(uploaded.uploadedAnswerImageUrls || []).filter(
              (url): url is string => Boolean(url),
            ),
            ...(uploaded.uploadedAnswerAudioUrls || []).filter(
              (url): url is string => Boolean(url),
            ),
          ].map((url) => this.questionsService.deleteFile(url)),
        );
      }
      flashToastError(
        req,
        'Failed to Create Question',
        (err instanceof Error ? err.message : null) ||
          'Unable to create question.',
      );
      return res.redirect(`/quiz/${quizId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Get('formCreate/:quizId')
  async formCreate(
    @Req() req: Request,
    @Res() res: Response,
    @Param('quizId') quizId: string,
  ) {
    const quiz = await this.quizService.findOne(quizId);
    res.render('admin/questions/create', { user: req.user, quiz });
  }

  @Roles('admin', 'super_admin')
  @Get('FormEdit/:questionId')
  async findQuestions(
    @Req() req: Request,
    @Res() res: Response,
    @Param('questionId') questionId: string,
  ) {
    const question = await this.questionsService.findOne(questionId);
    const hasAttempts = question.quiz?.id
      ? await this.quizService.hasAttempts(question.quiz.id)
      : false;
    const isAttempted =
      hasAttempts &&
      !this.questionsService.hasMissingMultipleChoiceAnswers(question);
    res.render('admin/questions/edit', {
      user: req.user,
      question,
      isAttempted,
    });
  }

  @Roles('user')
  @Get('quiz/:sessionId/:courseId')
  async findQuestionsBySession(
    @Param('sessionId') sessionId: string,
    @Param('courseId') courseId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const session = await this.sessionService.findOne(sessionId);
    const questions = await this.questionsService.findQuestions(sessionId);
    res.render('user/quiz/quiz', {
      user: req.user,
      questions,
      session,
      courseId,
      bareShell: true,
    });
  }

  @Roles('admin', 'super_admin')
  @Patch(':questionId/:quizId')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'image', maxCount: 1 },
        { name: 'audio', maxCount: 1 },
        { name: 'answerImageA', maxCount: 1 },
        { name: 'answerImageB', maxCount: 1 },
        { name: 'answerImageC', maxCount: 1 },
        { name: 'answerImageD', maxCount: 1 },
        { name: 'answerAudioA', maxCount: 1 },
        { name: 'answerAudioB', maxCount: 1 },
        { name: 'answerAudioC', maxCount: 1 },
        { name: 'answerAudioD', maxCount: 1 },
      ],
      multerConfigMemoryOnly,
    ),
    QuestionMediaInterceptor,
  )
  async update(
    @Param('questionId') questionId: string,
    @Param('quizId') quizId: string,
    @Body() updateQuestionDto: UpdateQuestionDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    let questions: Awaited<ReturnType<QuestionsService['findOne']>>;
    let updateSaved = false;
    try {
      questions = await this.questionsService.findOne(questionId);
      const body = req.body as {
        uploadedImageUrls?: string[];
        uploadedAudioUrls?: string[];
        uploadedAnswerImageUrls?: Array<string | null>;
        uploadedAnswerAudioUrls?: Array<string | null>;
        removeImage?: string;
        removeAudio?: string;
        removeAnswerImageA?: string;
        removeAnswerImageB?: string;
        removeAnswerImageC?: string;
        removeAnswerImageD?: string;
        removeAnswerAudioA?: string;
        removeAnswerAudioB?: string;
        removeAnswerAudioC?: string;
        removeAnswerAudioD?: string;
      };
      const uploadedImage = body.uploadedImageUrls?.[0];
      const uploadedAudio = body.uploadedAudioUrls?.[0];

      if (uploadedImage) {
        updateQuestionDto.image = uploadedImage;
      } else if (body.removeImage === 'true') {
        updateQuestionDto.image = null;
      }
      if (uploadedAudio) {
        updateQuestionDto.audio = uploadedAudio;
      } else if (body.removeAudio === 'true') {
        updateQuestionDto.audio = null;
      }

      const finalQuestionImage =
        updateQuestionDto.image !== undefined
          ? updateQuestionDto.image
          : questions.image;
      const finalQuestionAudio =
        updateQuestionDto.audio !== undefined
          ? updateQuestionDto.audio
          : questions.audio;
      this.assertSingleMedia(
        finalQuestionImage,
        finalQuestionAudio,
        'Question',
      );

      const hasAttempts = await this.quizService.hasAttempts(quizId);
      const canSwitchType =
        !hasAttempts ||
        this.questionsService.hasMissingMultipleChoiceAnswers(questions);
      const previousType = questions.questionType;
      const targetType =
        canSwitchType &&
        (updateQuestionDto.questionType === 'voice_note' ||
          updateQuestionDto.questionType === 'multiple_choice')
          ? updateQuestionDto.questionType
          : previousType;
      const isVoiceNote = targetType === 'voice_note';
      const removeAnswerImages: Record<string, string | undefined> = {
        A: body.removeAnswerImageA,
        B: body.removeAnswerImageB,
        C: body.removeAnswerImageC,
        D: body.removeAnswerImageD,
      };
      const answerImages = ['A', 'B', 'C', 'D'].map((letter, index) => {
        const uploadedUrl = body.uploadedAnswerImageUrls?.[index];
        const removeImage = removeAnswerImages[letter] === 'true';
        return uploadedUrl || removeImage ? (uploadedUrl ?? null) : undefined;
      });
      const removeAnswerAudios: Record<string, string | undefined> = {
        A: body.removeAnswerAudioA,
        B: body.removeAnswerAudioB,
        C: body.removeAnswerAudioC,
        D: body.removeAnswerAudioD,
      };
      const answerAudios = ['A', 'B', 'C', 'D'].map((letter, index) => {
        const uploadedUrl = body.uploadedAnswerAudioUrls?.[index];
        const removeAudio = removeAnswerAudios[letter] === 'true';
        return uploadedUrl || removeAudio ? (uploadedUrl ?? null) : undefined;
      });

      if (!isVoiceNote) {
        ['A', 'B', 'C', 'D'].forEach((letter, index) => {
          const existingAnswer = questions.answers?.[index];
          const finalImg =
            answerImages[index] !== undefined
              ? answerImages[index]
              : existingAnswer?.image;
          const finalAud =
            answerAudios[index] !== undefined
              ? answerAudios[index]
              : existingAnswer?.audio;
          this.assertSingleMedia(finalImg, finalAud, `Answer ${letter}`);
        });
      }

      await this.questionsService.update(
        questionId,
        updateQuestionDto,
        answerImages,
        answerAudios,
        canSwitchType,
      );
      updateSaved = true;
      if (questions.image && updateQuestionDto.image !== undefined) {
        await this.questionsService.deleteFile(questions.image);
      }
      if (questions.audio && updateQuestionDto.audio !== undefined) {
        await this.questionsService.deleteFile(questions.audio);
      }
      if (isVoiceNote && previousType !== 'voice_note') {
        await Promise.all(
          questions.answers
            .flatMap((answer) => [answer.image, answer.audio])
            .filter((url): url is string => Boolean(url))
            .map((url) => this.questionsService.deleteFile(url)),
        );
      } else if (!isVoiceNote) {
        await Promise.all(
          questions.answers
            .filter(
              (answer, index) =>
                answer.image && answerImages[index] !== undefined,
            )
            .map((answer) => this.questionsService.deleteFile(answer.image!)),
        );
        await Promise.all(
          questions.answers
            .filter(
              (answer, index) =>
                answer.audio && answerAudios[index] !== undefined,
            )
            .map((answer) => this.questionsService.deleteFile(answer.audio!)),
        );
      }
      flashToast(
        req,
        'Changes Saved',
        'The question information has been updated.',
      );
      res.redirect(`/quiz/${quizId}`);
    } catch (error: unknown) {
      const body = req.body as {
        uploadedImageUrls?: string[];
        uploadedAudioUrls?: string[];
        uploadedAnswerImageUrls?: Array<string | null>;
        uploadedAnswerAudioUrls?: Array<string | null>;
      };
      if (!updateSaved) {
        await Promise.all(
          [
            ...(body.uploadedImageUrls || []),
            ...(body.uploadedAudioUrls || []),
            ...(body.uploadedAnswerImageUrls || []).filter(
              (url): url is string => Boolean(url),
            ),
            ...(body.uploadedAnswerAudioUrls || []).filter(
              (url): url is string => Boolean(url),
            ),
          ].map((url) => this.questionsService.deleteFile(url)),
        );
      }
      flashToastError(
        req,
        'Failed to Update Question',
        (error instanceof Error ? error.message : null) ||
          'Unable to update question.',
      );
      res.redirect(`/quiz/${quizId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Delete(':questionId/:quizId')
  async remove(
    @Param('quizId') quizId: string,
    @Param('questionId') questionId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      if (await this.quizService.hasAttempts(quizId)) {
        flashToastError(
          req,
          'Cannot Delete Question',
          'Quiz cannot be edited because it has already been attempted by a user.',
        );
        return res.redirect(`/quiz/${quizId}`);
      }
      const questions = await this.questionsService.findOne(questionId);
      if (questions.image) {
        await this.questionsService.deleteFile(questions.image);
      }
      if (questions.audio) {
        await this.questionsService.deleteFile(questions.audio);
      }
      await Promise.all(
        questions.answers
          .map((answer) => answer.image)
          .filter((url): url is string => Boolean(url))
          .map((url) => this.questionsService.deleteFile(url)),
      );
      await Promise.all(
        questions.answers
          .map((answer) => answer.audio)
          .filter((url): url is string => Boolean(url))
          .map((url) => this.questionsService.deleteFile(url)),
      );
      await this.questionsService.remove(questionId);
      flashToast(
        req,
        'Question Deleted',
        'The question has been permanently removed.',
      );
      res.redirect(`/quiz/${quizId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to Delete Question',
        (error instanceof Error ? error.message : null) ||
          'Unable to delete question.',
      );
      res.redirect(`/quiz/${quizId}`);
    }
  }
}
