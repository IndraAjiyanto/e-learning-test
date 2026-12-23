import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Res,
  Req,
  UsePipes,
  ValidationPipe,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import {
  flashToast,
  flashToastError,
  preserveFlashMessages,
} from 'src/common/utils/toast.util';
import { CreateQuizDto } from './dto/create-quiz.dto';
import { UpdateQuizDto } from './dto/update-quiz.dto';
import { QuizService } from './quiz.service';

@UseGuards(AuthenticatedGuard)
@Controller('quiz')
export class QuizController {
  constructor(private readonly quizService: QuizService) {}

  @Roles('admin', 'super_admin')
  @Post(':weeksId')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async create(
    @Param('weeksId', new ParseUUIDPipe()) weeksId: string,
    @Body() createQuizDto: CreateQuizDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.quizService.createForWeek(weeksId, createQuizDto);
    if (result.status === 'error') {
      flashToastError(req, 'Failed to Create Quiz', result.message);
      return res.redirect(result.redirectUrl);
    }

    flashToast(
      req,
      'Quiz Created',
      'The new quiz has been added to this week.',
    );
    return res.redirect(result.redirectUrl);
  }

  @Roles('admin', 'super_admin')
  @Get('formCreate/:weeksId')
  formCreate(
    @Param('weeksId', new ParseUUIDPipe()) weeksId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    res.render('admin/quiz/create', { weeksId, user: req.user });
  }

  @Roles('admin', 'super_admin')
  @Get(':quizId')
  async findOne(
    @Param('quizId') quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.quizService.resolveAdminDetailPage(quizId);
    if (result.status === 'redirect_syllabus') {
      preserveFlashMessages(req, res);
      return res.redirect(result.redirectUrl);
    }

    res.render('admin/quiz/detail', {
      user: req.user,
      quiz: result.quiz,
      questions: result.questions,
      isAttempted: result.isAttempted,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('formEdit/:quizId')
  async formEdit(
    @Param('quizId') quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const quiz = await this.quizService.findOne(quizId);
    res.render('admin/quiz/edit', { user: req.user, quiz });
  }

  @Roles('user')
  @Get('form/:quizId')
  async formQuiz(
    @Param('quizId') quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.quizService.resolveQuizOverviewPage(
      req.user!.id,
      quizId,
    );
    if (result.status === 'locked') {
      req.flash('error', result.message);
      return res.redirect(result.redirectUrl);
    }

    res.render('user/quiz/quiz', {
      user: req.user,
      quiz: result.quiz,
      scores: result.scores,
      questions: result.questions,
      attempts: result.attempts,
      best: result.best,
      isOngoing: result.isOngoing,
      passed: result.passed,
      hasVoiceNote: result.hasVoiceNote,
      hasMultipleChoice: result.hasMultipleChoice,
      questionCount: result.questionCount,
      bareShell: true,
    });
  }

  @Roles('user')
  @Get('start/:quizId')
  async startQuiz(
    @Param('quizId') quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.quizService.resolveStartQuizPage(
      req.user!.id,
      quizId,
    );
    if (result.status === 'locked') {
      req.flash('error', result.message);
      return res.redirect(result.redirectUrl);
    }

    if (result.status === 'already_passed') {
      flashToast(
        req,
        'Quiz Already Completed',
        'You have already passed this quiz and cannot take it again.',
      );
      return res.redirect(result.redirectUrl);
    }

    if (result.status === 'unavailable') {
      flashToast(req, 'Quiz Unavailable', 'Soal kuis belum tersedia.');
      return res.redirect(result.redirectUrl);
    }

    res.render('user/quiz/start', {
      user: req.user,
      quizId: result.quizId,
      quiz: result.quiz,
      pertanyaan: result.pertanyaan,
      savedAnswers: result.savedAnswers,
      savedVoiceAnswers: result.savedVoiceAnswers,
      hasVoiceNote: result.hasVoiceNote,
      hasMultipleChoice: result.hasMultipleChoice,
      isOngoing: result.isOngoing,
      ...(result.check ? {} : { remainingTime: result.remainingTime }),
      check: result.check,
      bareShell: true,
    });
  }

  @Roles('admin', 'super_admin')
  @Patch(':quizId')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async update(
    @Param('quizId') quizId: string,
    @Body() updateQuizDto: UpdateQuizDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.quizService.updateQuiz(quizId, updateQuizDto);
    if (result.status === 'error') {
      flashToastError(req, 'Failed to Update Quiz', result.message);
      return res.redirect(result.redirectUrl);
    }

    flashToast(req, 'Changes Saved', 'The quiz information has been updated.');
    return res.redirect(result.redirectUrl);
  }

  @Roles('admin', 'super_admin')
  @Delete(':quizId/:weeksId')
  async remove(
    @Param('weeksId', new ParseUUIDPipe()) weeksId: string,
    @Param('quizId', new ParseUUIDPipe()) quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.quizService.removeForWeek(quizId, weeksId);
    if (result.status === 'error') {
      flashToastError(req, 'Failed to Delete Quiz', result.message);
      return res.redirect(result.redirectUrl);
    }

    flashToast(req, 'Quiz Deleted', 'The quiz has been permanently removed.');
    return res.redirect(result.redirectUrl);
  }
}
