import {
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
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import {
  QUESTION_MEDIA_FIELDS,
  QuestionMediaInterceptor,
} from './interceptors/question-media.interceptor';
import { QuestionsService } from './questions.service';
import { QuestionUpdateBody, QuestionUploadBody } from './questions.types';

@UseGuards(AuthenticatedGuard)
@Controller('question')
export class QuestionsController {
  constructor(private readonly questionsService: QuestionsService) {}

  @Roles('admin', 'super_admin')
  @Post(':quizId')
  @UseInterceptors(
    FileFieldsInterceptor(QUESTION_MEDIA_FIELDS, multerConfigMemoryOnly),
    QuestionMediaInterceptor,
  )
  async create(
    @Res() res: Response,
    @Req() req: Request,
    @Body() createQuestionDto: CreateQuestionDto,
    @Param('quizId') quizId: string,
  ) {
    const result = await this.questionsService.createForQuiz(
      quizId,
      createQuestionDto,
      req.body as QuestionUploadBody,
    );

    if (result.status === 'locked') {
      flashToastError(
        req,
        'Cannot Add Question',
        'Quiz cannot be edited because it has already been attempted by a user.',
      );
      return res.redirect(result.redirectUrl);
    }

    if (result.status === 'error') {
      flashToastError(req, 'Failed to Create Question', result.message);
      return res.redirect(result.redirectUrl);
    }

    flashToast(
      req,
      'Question Created',
      'The new question has been added to this quiz.',
    );
    return res.redirect(result.redirectUrl);
  }

  @Roles('admin', 'super_admin')
  @Get('formCreate/:quizId')
  async formCreate(
    @Req() req: Request,
    @Res() res: Response,
    @Param('quizId') quizId: string,
  ) {
    const { quiz } = await this.questionsService.getCreateFormViewData(quizId);
    res.render('admin/questions/create', { user: req.user, quiz });
  }

  @Roles('admin', 'super_admin')
  @Get('FormEdit/:questionId')
  async findQuestions(
    @Req() req: Request,
    @Res() res: Response,
    @Param('questionId') questionId: string,
  ) {
    const { question, isAttempted } =
      await this.questionsService.getEditFormViewData(questionId);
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
    const viewData = await this.questionsService.getSessionQuizViewData(
      sessionId,
      courseId,
    );
    res.render('user/quiz/quiz', {
      user: req.user,
      questions: viewData.questions,
      session: viewData.session,
      courseId: viewData.courseId,
      bareShell: true,
    });
  }

  @Roles('admin', 'super_admin')
  @Patch(':questionId/:quizId')
  @UseInterceptors(
    FileFieldsInterceptor(QUESTION_MEDIA_FIELDS, multerConfigMemoryOnly),
    QuestionMediaInterceptor,
  )
  async update(
    @Param('questionId') questionId: string,
    @Param('quizId') quizId: string,
    @Body() updateQuestionDto: UpdateQuestionDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.questionsService.updateForQuiz(
      questionId,
      quizId,
      updateQuestionDto,
      req.body as QuestionUpdateBody,
    );

    if (result.status === 'error') {
      flashToastError(req, 'Failed to Update Question', result.message);
      return res.redirect(result.redirectUrl);
    }

    flashToast(
      req,
      'Changes Saved',
      'The question information has been updated.',
    );
    return res.redirect(result.redirectUrl);
  }

  @Roles('admin', 'super_admin')
  @Delete(':questionId/:quizId')
  async remove(
    @Param('quizId') quizId: string,
    @Param('questionId') questionId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.questionsService.removeForQuiz(
      questionId,
      quizId,
    );

    if (result.status === 'locked') {
      flashToastError(
        req,
        'Cannot Delete Question',
        'Quiz cannot be edited because it has already been attempted by a user.',
      );
      return res.redirect(result.redirectUrl);
    }

    if (result.status === 'error') {
      flashToastError(req, 'Failed to Delete Question', result.message);
      return res.redirect(result.redirectUrl);
    }

    flashToast(
      req,
      'Question Deleted',
      'The question has been permanently removed.',
    );
    return res.redirect(result.redirectUrl);
  }
}
