import {
  BadRequestException,
  Controller,
  Post,
  Body,
  Param,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserAnswersService } from './user_answers.service';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { QuizService } from 'src/quiz/quiz.service';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Request, Response } from 'express';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import {
  CreateUserAnswerDto,
  SaveVoiceAnswerDto,
  UserAnswerDto,
} from './dto/create-user_answer.dto';

@UseGuards(AuthenticatedGuard)
@Controller('answer-users')
export class UserAnswersController {
  constructor(
    private readonly userAnswersService: UserAnswersService,
    private readonly quizService: QuizService,
  ) {}

  @Roles('user')
  @Post('chose-answer')
  async choseAnswer(
    @Req() req: Request,
    @Res() res: Response,
    @Body() userAnswerDto: UserAnswerDto,
  ) {
    try {
      // Keamanan multi-user: paksa menggunakan user ID dari session yang terotentikasi
      userAnswerDto.userId = req.user!.id;
      await this.userAnswersService.createAnswer(userAnswerDto);
      return res.status(200).json({ success: true });
    } catch (error: unknown) {
      const err = error as Error;
      return res.status(500).json({
        success: false,
        message: err.message || 'Failed to save answer',
      });
    }
  }

  @Roles('user')
  @Post('voice-answer')
  @UseInterceptors(FileInterceptor('audio', multerConfigMemoryOnly))
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async saveVoiceAnswer(
    @Req() req: Request,
    @Res() res: Response,
    @Body() body: SaveVoiceAnswerDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    try {
      const question = await this.userAnswersService.findQuestionWithQuiz(
        body.questionsId,
      );
      if (question?.quiz?.id) {
        const isPassed = await this.quizService.isQuizPassed(
          req.user!.id,
          question.quiz.id,
        );
        if (isPassed) {
          throw new BadRequestException(
            'You have already passed this quiz and cannot modify answers.',
          );
        }
      }

      const saved = await this.userAnswersService.saveVoiceAnswer(
        req.user!.id,
        body.questionsId,
        body.transcriptText,
        file,
      );
      return res.status(200).json({
        success: true,
        voiceAudioUrl: saved.voiceAudioUrl,
        transcriptText: saved.transcriptText,
        similarityScore: saved.similarityScore,
        similarityThreshold: saved.similarityThreshold,
        isCorrect: saved.isCorrect,
        attemptCount: saved.attemptCount,
        maxAttempts: saved.maxAttempts,
      });
    } catch (error: unknown) {
      const status =
        error instanceof BadRequestException
          ? 400
          : error &&
              typeof error === 'object' &&
              'getStatus' in error &&
              typeof (error as { getStatus: () => number }).getStatus ===
                'function'
            ? (error as { getStatus: () => number }).getStatus()
            : 500;
      const err = error as Error;
      return res.status(status).json({
        success: false,
        message: err.message || 'Failed to save voice note answer',
      });
    }
  }

  @Roles('user')
  @Post(':quizId')
  async create(
    @Param('quizId') quizId: string,
    @Req() req: Request,
    @Res() res: Response,
    @Body() _createUserAnswerDto: CreateUserAnswerDto,
  ) {
    void _createUserAnswerDto;
    try {
      const isPassed = await this.quizService.isQuizPassed(
        req.user!.id,
        quizId,
      );
      if (isPassed) {
        flashToast(
          req,
          'Quiz Already Completed',
          'You have already passed this quiz and cannot take it again.',
        );
        return res.redirect(`/quiz/form/${quizId}`);
      }

      const userAnswer = await this.userAnswersService.searchAnswerUser(
        quizId,
        req.user!.id,
      );
      await this.userAnswersService.createScore(
        userAnswer,
        quizId,
        req.user!.id,
      );
      flashToast(
        req,
        'Quiz Completed',
        'Your answers have been submitted successfully.',
      );
      res.redirect(`/quiz/form/${quizId}`);
    } catch (error: unknown) {
      const err = error as Error;
      // Pastikan quizStart direset agar sesi berikutnya tidak langsung time's up
      try {
        await this.userAnswersService.resetQuizState(req.user!.id);
      } catch {
        // ignore
      }
      flashToastError(
        req,
        'Quiz not submitted',
        err.message || 'Please try again in a moment.',
      );
      res.redirect(`/quiz/form/${quizId}`);
    }
  }
}
