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
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { flashToast } from 'src/common/utils/toast.util';
import { CreateSessionDto } from './dto/create-session.dto';
import { UpdateSessionDto } from './dto/update-session.dto';
import { SessionService } from './session.service';

@UseGuards(AuthenticatedGuard)
@Controller('session')
export class SessionController {
  constructor(private readonly sessionService: SessionService) {}

  @Roles('admin', 'super_admin')
  @Post()
  async create(
    @Body() createSessionDto: CreateSessionDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.sessionService.createForWeek(createSessionDto);
    if (result.status === 'ok') {
      flashToast(
        req,
        'Session Created',
        'The new session has been added to this week.',
      );
    } else {
      req.flash('error', result.message);
    }
    res.redirect(result.redirectUrl);
  }

  @Roles('admin', 'super_admin')
  @Post(':weeksId')
  async createPertemuan(
    @Body() createPertemuanDto: CreateSessionDto,
    @Res() res: Response,
    @Param('weeksId') weeksId: string,
    @Req() req: Request,
  ) {
    const result = await this.sessionService.createForWeek(
      createPertemuanDto,
      weeksId,
    );
    if (result.status === 'ok') {
      flashToast(
        req,
        'Session Created',
        'The new session has been added to this week.',
      );
    } else {
      req.flash('error', result.message);
    }
    res.redirect(result.redirectUrl);
  }

  @Roles('admin', 'super_admin')
  @Get('formCreate/:weeksId')
  formCreate(
    @Param('weeksId') weeksId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    res.render('admin/session/create', { user: req.user, weeksId });
  }

  @Roles('admin', 'super_admin')
  @Get('formAdd/:id')
  formAdd(@Res() res: Response, @Req() req: Request, @Param('id') id: string) {
    res.render('admin/course/createPertemuan', { user: req.user, id });
  }

  @Roles('admin', 'super_admin')
  @Get('formEdit/:id')
  async formEdit(
    @Res() res: Response,
    @Req() req: Request,
    @Param('id') id: string,
  ) {
    const viewData = await this.sessionService.getEditFormViewData(id);
    res.render('admin/session/edit', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('logbooks/:sessionId')
  async getLogBook(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
  ) {
    const logbooks = await this.sessionService.findLogBook(sessionId);
    res.json(logbooks);
  }

  @Roles('admin', 'super_admin')
  @Get('logbooks-mentor/:sessionId')
  async getLogBookMentor(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
  ) {
    const mentor_logbook =
      await this.sessionService.findLogBookMentor(sessionId);
    res.json(mentor_logbook);
  }

  @Roles('admin', 'super_admin')
  @Get('attendance/:sessionId')
  async getAbsen(@Param('sessionId') sessionId: string, @Res() res: Response) {
    const attendances =
      await this.sessionService.findSessionAttendances(sessionId);
    res.json(attendances);
  }

  @Roles('admin', 'super_admin')
  @Get('task/:sessionId')
  async getTugas(@Param('sessionId') sessionId: string, @Res() res: Response) {
    const assignments = await this.sessionService.findTugas(sessionId);
    res.json(assignments);
  }

  @Roles('admin', 'super_admin')
  @Get('pdf/:sessionId')
  async getMateriPdf(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
  ) {
    const materialPdf =
      await this.sessionService.findSessionMaterialPdf(sessionId);
    res.json(materialPdf);
  }

  @Roles('admin', 'super_admin')
  @Get('video/:sessionId')
  async getMateriVideo(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
  ) {
    const materialVideo =
      await this.sessionService.findSessionMaterialVideo(sessionId);
    res.json(materialVideo);
  }

  @Roles('admin', 'super_admin')
  @Get('ppt/:sessionId')
  async getMateriPpt(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
  ) {
    const materialPpt =
      await this.sessionService.findSessionMaterialPpt(sessionId);
    res.json(materialPpt);
  }

  @Roles('admin', 'super_admin')
  @Get(':sessionId')
  async findOne(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const viewData = await this.sessionService.getDetailViewData(sessionId);
    res.render('admin/session/detail', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('admin', 'super_admin')
  @Patch(':sessionId')
  async update(
    @Param('sessionId') sessionId: string,
    @Body() updateSessionDto: UpdateSessionDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.sessionService.updateForWeek(
      sessionId,
      updateSessionDto,
    );
    if (result.status === 'ok') {
      flashToast(
        req,
        'Changes Saved',
        'The session information has been updated.',
      );
    } else {
      req.flash('error', result.message);
    }
    res.redirect(result.redirectUrl);
  }

  @Roles('admin', 'super_admin')
  @Delete(':id/:weeksId')
  async remove(
    @Param('id') id: string,
    @Param('weeksId') weeksId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.sessionService.removeForWeek(id, weeksId);
    if (result.status === 'ok') {
      flashToast(
        req,
        'Session Deleted',
        'The session has been permanently removed.',
      );
    } else {
      req.flash('error', result.message);
    }
    res.redirect(result.redirectUrl);
  }
}
