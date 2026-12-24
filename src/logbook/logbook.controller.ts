import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Res,
  Req,
} from '@nestjs/common';
import { LogbookService } from './logbook.service';
import { CreateLogbookDto } from './dto/create-logbook.dto';
import { UpdateLogbookDto } from './dto/update-logbook.dto';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { FileInterceptor } from '@nestjs/platform-express';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { Request, Response } from 'express';
import { ProcessStatus } from 'src/entities/types/process-status';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { LogbookUploadBody } from './logbook.types';
import {
  buildLogbookMyProgramUrl,
  extractLogbookErrorMessage,
  isLogbookAdminRole,
} from './mappers/logbook.mapper';

const LOGBOOK_DOCUMENTATION_VALIDATION = {
  maxSize: 5 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
  folder: 'logbook_user',
};

@UseGuards(AuthenticatedGuard)
@Controller('logbooks')
export class LogbookController {
  constructor(private readonly logbookService: LogbookService) {}

  @Roles('user', 'admin', 'super_admin')
  @Post(':sessionId')
  @UseInterceptors(
    FileInterceptor('documentation', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(LOGBOOK_DOCUMENTATION_VALIDATION)
  async create(
    @Param('sessionId') sessionId: string,
    @Body() createLogbookDto: CreateLogbookDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.logbookService.submitLogbook(
      sessionId,
      createLogbookDto,
      req.user,
      req.body as LogbookUploadBody,
    );

    if (result.status === 'disabled') {
      flashToastError(
        req,
        'Logbook is off for this program',
        'This program does not use logbooks.',
      );
      return res.redirect(result.redirectUrl);
    }

    if (result.status === 'failed') {
      flashToastError(req, 'Logbook not saved', result.message);
    } else if (result.audience === 'admin') {
      flashToast(
        req,
        'Logbook Created',
        'The new logbook entry has been added to this session.',
      );
    } else if (result.audience === 'user') {
      flashToast(
        req,
        'Logbook Created',
        'Your logbook has been submitted and is under review.',
      );
    }

    if (result.redirectUrl) {
      res.redirect(result.redirectUrl);
    }
  }

  @Roles('user')
  @Get('user/:courseId')
  async findLogBook(
    @Req() req: Request,
    @Res() res: Response,
    @Param('courseId') courseId: string,
  ) {
    const logbooks = await this.logbookService.findLogBook(
      req.user!.id,
      courseId,
    );
    res.render('user/logbooks/index', {
      user: req.user,
      logbooks,
      logbook: logbooks,
      courseId,
      bareShell: true,
    });
  }

  @Roles('user')
  @Get('formCreate/:sessionId/:courseId')
  async createLogbook(
    @Param('sessionId') sessionId: string,
    @Param('courseId') courseId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    // Program SPL bisa mematikan logbook. Antarmukanya memang sudah tidak
    // menampilkan tombol apa pun, tetapi URL ini masih bisa diketik langsung
    // atau tersimpan di riwayat peramban.
    if (!(await this.logbookService.logbookEnabledForCourse(courseId))) {
      flashToastError(
        req,
        'Logbook is off for this program',
        'This program does not use logbooks.',
      );
      return res.redirect(buildLogbookMyProgramUrl(req.user!.id, courseId));
    }
    res.render('user/logbooks/createLog', {
      user: req.user,
      sessionId,
      courseId,
      bareShell: true,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('formEdit/:logbookId')
  async formEdit(
    @Param('logbookId') logbookId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const logbook = await this.logbookService.findOne(logbookId);
    if (isLogbookAdminRole(req.user!.role)) {
      res.render('admin/logbooks/edit', { user: req.user, logbook });
    } else {
      res.render('user/logbooks/edit', {
        user: req.user,
        logbook,
        bareShell: true,
      });
    }
  }

  @Roles('user', 'admin', 'super_admin')
  @Get(':logbookId')
  async findOne(
    @Param('logbookId') logbookId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const logbook = await this.logbookService.findOne(logbookId);
    res.render('user/logbooks/detail', {
      user: req.user,
      logbook,
      bareShell: true,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('create/:sessionId')
  async createLogbookUser(
    @Param('sessionId') sessionId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const users = await this.logbookService.findUsers(sessionId);
    res.render('admin/logbooks/create', { user: req.user, sessionId, users });
  }

  @Roles('admin', 'user', 'super_admin')
  @Patch(':logbookId')
  @UseInterceptors(
    FileInterceptor('documentation', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(LOGBOOK_DOCUMENTATION_VALIDATION)
  async update(
    @UploadedFile() documentation: Express.Multer.File,
    @Param('logbookId') logbookId: string,
    @Body() updateLogbookDto: UpdateLogbookDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.logbookService.updateWithDocumentation(
      logbookId,
      updateLogbookDto,
      req.user,
      {
        hasNewDocumentation: Boolean(documentation && documentation.size > 0),
        uploadBody: req.body as LogbookUploadBody,
        uploadedFilePath: documentation?.path,
      },
    );

    if (result.status === 'failed') {
      flashToastError(req, 'Logbook not saved', result.message);
    } else {
      flashToast(req, 'Changes Saved', 'The logbook has been updated.');
    }

    if (result.redirectUrl) {
      res.redirect(result.redirectUrl);
    }
  }

  @Roles('admin', 'super_admin')
  @Patch(':logbookId/:proses')
  async updateProses(
    @Body() updateLogbookDto: UpdateLogbookDto,
    @Param('logbookId') logbookId: string,
    @Param('proses') proses: ProcessStatus,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.logbookService.updateProcessStatus(
      logbookId,
      updateLogbookDto,
      proses,
    );

    if (result.status === 'locked') {
      flashToastError(
        req,
        'Status Locked',
        'Logbook status cannot be changed once approved or rejected.',
      );
    } else if (result.status === 'failed') {
      req.flash('error', result.message);
    } else {
      flashToast(req, 'Status Updated', 'The logbook status has been updated.');
    }
    res.redirect(result.redirectUrl);
  }

  @Roles('admin', 'super_admin')
  @Delete(':sessionId/:logbookId')
  async remove(
    @Param('logbookId') logbookId: string,
    @Param('sessionId') sessionId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      await this.logbookService.removeWithAssets(logbookId);
      flashToast(
        req,
        'Logbook Deleted',
        'The logbook has been permanently removed.',
      );
    } catch (error: unknown) {
      flashToastError(
        req,
        'Cannot Delete Logbook',
        extractLogbookErrorMessage(error, 'Failed to delete logbook'),
      );
    }
    res.redirect(`/session/${sessionId}`);
  }
}
