import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  ParseUUIDPipe,
  Delete,
  Res,
  Req,
  Query,
} from '@nestjs/common';
import { SyllabusService } from './syllabus.service';
import { CreateSyllabusDto } from './dto/create-syllabus.dto';
import { UpdateSyllabusDto } from './dto/update-syllabus.dto';
import { CreateQuizDto } from 'src/quiz/dto/create-quiz.dto';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Request, Response } from 'express';
import { flashToast } from 'src/common/utils/toast.util';
import {
  extractSyllabusErrorMessage,
  resolveQuizRemovalRedirectUrl,
} from './mappers/syllabus.mapper';

@Controller('syllabus')
export class SyllabusController {
  constructor(private readonly syllabusService: SyllabusService) {}

  @Roles('admin', 'super_admin')
  @Post(':courseId')
  async create(
    @Param('courseId') courseId: string,
    @Body() createSyllabusDto: CreateSyllabusDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.syllabusService.create(createSyllabusDto, courseId);
      flashToast(
        req,
        'Syllabus Created',
        'The new syllabus has been added to the program.',
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractSyllabusErrorMessage(error, 'Syllabus failed to create'),
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Get('course/:courseId')
  async getByCourse(@Param('courseId') courseId: string, @Res() res: Response) {
    const syllabusList = await this.syllabusService.findByCourse(courseId);
    res.json(syllabusList);
  }

  @Roles('admin', 'super_admin')
  @Get('formEdit/:id')
  async formEdit(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const viewData = await this.syllabusService.getEditFormViewData(id);
    if (!viewData) {
      req.flash('error', 'Syllabus not found');
      return res.redirect('/program');
    }
    return res.render('admin/course/edit_syllabus', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/quiz/:syllabusId')
  async getQuiz(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
    @Res() res: Response,
  ) {
    const quiz = await this.syllabusService.findQuiz(syllabusId);
    res.json(quiz);
  }

  @Roles('admin', 'super_admin')
  @Get('quiz/create/:id')
  async formCreateQuiz(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const viewData = await this.syllabusService.getCreateQuizFormViewData(id);
    if (!viewData) {
      req.flash('error', 'Syllabus not found');
      return res.redirect('/program');
    }
    return res.render('admin/course/create_quiz', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('admin', 'super_admin')
  @Post('quiz/:syllabusId')
  async createQuiz(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
    @Body() createQuizDto: CreateQuizDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.syllabusService.createQuiz(syllabusId, createQuizDto);
      flashToast(
        req,
        'Quiz Created',
        'The new quiz has been added to this syllabus.',
      );
      res.redirect(`/syllabus/${syllabusId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractSyllabusErrorMessage(error, 'Failed to create quiz'),
      );
      res.redirect(`/syllabus/${syllabusId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Get('quiz/detail/:id')
  async detailQuiz(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.syllabusService.resolveQuizDetailPage(id);
    if (result.action === 'not_found') {
      flashToast(
        req,
        'Quiz Not Found',
        'Belum ada quiz yang dibuat untuk syllabus ini.',
      );
      return res.redirect(result.redirectUrl);
    }

    return res.render('admin/course/detail_quiz', {
      user: req.user,
      ...result.viewData,
    });
  }

  @Roles('admin', 'super_admin')
  @Delete('quiz/:quizId')
  async removeQuiz(
    @Param('quizId', new ParseUUIDPipe()) quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const { syllabusId } = await this.syllabusService.removeQuiz(quizId);
      flashToast(req, 'Quiz Deleted', 'The quiz has been permanently removed.');
      return res.redirect(
        resolveQuizRemovalRedirectUrl(req.headers.referer, syllabusId),
      );
    } catch (error: unknown) {
      req.flash(
        'error',
        extractSyllabusErrorMessage(error, 'Failed to delete quiz'),
      );
      return res.redirect('back');
    }
  }

  @Roles('admin', 'super_admin')
  @Get('pdf/:syllabusId')
  async findPdfMaterials(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
  ) {
    return this.syllabusService.findMaterialsByType(syllabusId, 'pdf');
  }

  @Roles('admin', 'super_admin')
  @Get('ppt/:syllabusId')
  async findPptMaterials(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
  ) {
    return this.syllabusService.findMaterialsByType(syllabusId, 'ppt');
  }

  @Roles('admin', 'super_admin')
  @Get('video/:syllabusId')
  async findVideoMaterials(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
  ) {
    return this.syllabusService.findMaterialsByType(syllabusId, 'video');
  }

  @Roles('admin', 'super_admin')
  @Get(':syllabusId')
  async findOne(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const viewData =
      await this.syllabusService.getAdminDetailViewData(syllabusId);
    if (!viewData) {
      req.flash('error', 'Syllabus not found');
      return res.redirect('/program');
    }
    res.render('admin/course/detail_syllabus_item', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('learn/:syllabusId')
  async detailForUser(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.syllabusService.resolveLearnDetailPage(
      syllabusId,
      req.user!,
    );
    if (result.action === 'redirect_error') {
      req.flash('error', result.message);
      return res.redirect(result.redirectUrl);
    }
    res.render('user/syllabus/detail', {
      user: req.user,
      ...result.viewData,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('learn/:syllabusId/view/ppt')
  async viewPpt(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
    @Query('materialId') materialId: string | undefined,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.syllabusService.resolvePptViewerPage(
      syllabusId,
      materialId,
      req.user!,
    );
    if (result.action === 'redirect_error') {
      req.flash('error', result.message);
      return res.redirect(result.redirectUrl);
    }
    return res.render('user/syllabus/ppt_viewer', {
      user: req.user,
      ...result.viewData,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('learn/:syllabusId/materials/:materialId/download')
  async downloadMaterialById(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
    @Param('materialId', new ParseUUIDPipe()) materialId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.syllabusService.resolveLearnMaterialDownload(
      syllabusId,
      materialId,
      req.user!,
    );

    if (result.action === 'stream') {
      res.set({
        'Content-Type': result.contentType,
        'Content-Disposition': `attachment; filename="${encodeURIComponent(result.filename)}"`,
      });
      result.stream.pipe(res);
      return;
    }

    if (result.action === 'download_local') {
      return res.download(result.filePath, result.filename);
    }

    if (result.action === 'redirect_external') {
      return res.redirect(result.redirectUrl);
    }

    req.flash('error', result.message);
    return res.redirect(result.redirectUrl);
  }

  @Roles('admin', 'super_admin')
  @Patch('update/:syllabusId')
  async update(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
    @Body() updateSyllabusDto: UpdateSyllabusDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      await this.syllabusService.update(syllabusId, updateSyllabusDto);
      flashToast(
        req,
        'Changes Saved',
        'The syllabus information has been updated.',
      );
      res.redirect(`/syllabus/${syllabusId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractSyllabusErrorMessage(error, 'Syllabus failed to update'),
      );
      res.redirect(`/syllabus/${syllabusId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Post('update/:syllabusId')
  async updatePost(
    @Param('syllabusId', new ParseUUIDPipe()) syllabusId: string,
    @Body() updateSyllabusDto: UpdateSyllabusDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.update(syllabusId, updateSyllabusDto, req, res);
  }

  @Roles('admin', 'super_admin')
  @Delete(':id/:courseId')
  async remove(
    @Param('id') id: string,
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.syllabusService.remove(id);
      flashToast(
        req,
        'Syllabus Deleted',
        'The syllabus has been permanently removed.',
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractSyllabusErrorMessage(error, 'Syllabus failed to delete'),
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    }
  }
}
