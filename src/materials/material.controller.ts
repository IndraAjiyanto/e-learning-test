import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import {
  createMemoryConfig,
  multerConfigMemoryOnly,
} from 'src/common/config/multer.config';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ValidateFile } from 'src/common/decorators/validate-file.decorator';
import { FileUploadExceptionFilter } from 'src/common/filters/file-upload-exception.filter';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { MulterErrorInterceptor } from 'src/common/interceptors/multer-error.interceptor';
import { ValidateFileInterceptor } from 'src/common/interceptors/validate-file.interceptor';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { FileType } from 'src/entities/materials.entity';
import { CreateMaterialDto } from './dto/create-material.dto';
import { UpdateMaterialDto } from './dto/update-material.dto';
import {
  extractMaterialErrorMessage,
  extractUploadedFileUrl,
} from './mappers/material.mapper';
import { MaterialService } from './material.service';

const CREATE_PDF_FILE_OPTIONS = {
  maxSize: 10 * 1024 * 1024,
  allowedTypes: ['application/pdf'],
  fileExtensions: ['.pdf'],
  folder: 'material/pdf',
  resourceType: 'raw' as const,
};

const UPDATE_PDF_FILE_OPTIONS = {
  maxSize: 10 * 1024 * 1024,
  allowedTypes: ['application/pdf'],
  fileExtensions: ['.pdf'],
  folder: 'materi/pdf',
};

@UseGuards(AuthenticatedGuard)
@UseFilters(FileUploadExceptionFilter)
@UseInterceptors(MulterErrorInterceptor)
@Controller('learning-material')
export class MaterialController {
  constructor(private readonly materialService: MaterialService) {}

  @Roles('admin', 'super_admin')
  @Post('pdf/:sessionId')
  @UseInterceptors(
    FileInterceptor('file', multerConfigMemoryOnly),
    ValidateFileInterceptor,
  )
  @ValidateFile(CREATE_PDF_FILE_OPTIONS)
  async createPdf(
    @Body() createMaterialDto: CreateMaterialDto,
    @Res() res: Response,
    @Param('sessionId') sessionId: string,
    @Req() req: Request,
    @UploadedFile() file: Express.Multer.File,
  ) {
    try {
      await this.materialService.createSessionPdf({
        sessionId,
        dto: createMaterialDto,
        file,
        uploadedFileUrl: extractUploadedFileUrl(req.body),
      });
      flashToast(
        req,
        'Material Created',
        'The new PDF material has been added to this session.',
      );
      res.redirect(`/session/${sessionId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to create material',
        extractMaterialErrorMessage(error, 'Failed to create PDF material'),
      );
      res.redirect(`/session/${sessionId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Post('ppt/:sessionId')
  @UseInterceptors(
    FileInterceptor(
      'file',
      createMemoryConfig({ fileTypes: ['ppt'], maxSize: 50 }),
    ),
  )
  async createPpt(
    @Body() createMaterialDto: CreateMaterialDto,
    @Res() res: Response,
    @Param('sessionId') sessionId: string,
    @Req() req: Request,
    @UploadedFile() file: Express.Multer.File,
  ) {
    try {
      await this.materialService.createSessionPpt({
        sessionId,
        dto: createMaterialDto,
        file,
      });
      flashToast(
        req,
        'Material Created',
        'The new PPT material has been added to this session.',
      );
      res.redirect(`/session/${sessionId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to create material',
        extractMaterialErrorMessage(error, 'Failed to create PPT material'),
      );
      res.redirect(`/session/${sessionId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Post('video/:sessionId')
  async createVideo(
    @Body() createMaterialDto: CreateMaterialDto,
    @Res() res: Response,
    @Param('sessionId') sessionId: string,
    @Req() req: Request,
  ) {
    try {
      await this.materialService.createSessionVideo(
        sessionId,
        createMaterialDto,
      );
      flashToast(
        req,
        'Material Created',
        'The new video material has been added to this session.',
      );
      res.redirect(`/session/${sessionId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to create material',
        extractMaterialErrorMessage(error, 'Failed to create video material'),
      );
      res.redirect(`/session/${sessionId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Post('syllabus/pdf/:syllabusId')
  @UseInterceptors(
    FileInterceptor('file', multerConfigMemoryOnly),
    ValidateFileInterceptor,
  )
  @ValidateFile(CREATE_PDF_FILE_OPTIONS)
  async createPdfForSyllabus(
    @Body() createMaterialDto: CreateMaterialDto,
    @Res() res: Response,
    @Param('syllabusId') syllabusId: string,
    @Req() req: Request,
    @UploadedFile() file: Express.Multer.File,
  ) {
    try {
      await this.materialService.createSyllabusPdf({
        syllabusId,
        dto: createMaterialDto,
        file,
        uploadedFileUrl: extractUploadedFileUrl(req.body),
      });
      flashToast(
        req,
        'Material Created',
        'The new PDF material has been added to this syllabus.',
      );
      res.redirect(`/syllabus/${syllabusId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to create material',
        extractMaterialErrorMessage(error, 'Failed to create PDF material'),
      );
      res.redirect(`/syllabus/${syllabusId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Post('syllabus/ppt/:syllabusId')
  @UseInterceptors(
    FileInterceptor(
      'file',
      createMemoryConfig({ fileTypes: ['ppt'], maxSize: 50 }),
    ),
  )
  async createPptForSyllabus(
    @Body() createMaterialDto: CreateMaterialDto,
    @Res() res: Response,
    @Param('syllabusId') syllabusId: string,
    @Req() req: Request,
    @UploadedFile() file: Express.Multer.File,
  ) {
    try {
      await this.materialService.createSyllabusPpt({
        syllabusId,
        dto: createMaterialDto,
        file,
      });
      flashToast(
        req,
        'Material Created',
        'The new PPT material has been added to this syllabus.',
      );
      res.redirect(`/syllabus/${syllabusId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to create material',
        extractMaterialErrorMessage(error, 'Failed to create PPT material'),
      );
      res.redirect(`/syllabus/${syllabusId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Post('syllabus/video/:syllabusId')
  async createVideoForSyllabus(
    @Body() createMaterialDto: CreateMaterialDto,
    @Res() res: Response,
    @Param('syllabusId') syllabusId: string,
    @Req() req: Request,
  ) {
    try {
      await this.materialService.createSyllabusVideo(
        syllabusId,
        createMaterialDto,
      );
      flashToast(
        req,
        'Material Created',
        'The new video material has been added to this syllabus.',
      );
      res.redirect(`/syllabus/${syllabusId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to create material',
        extractMaterialErrorMessage(error, 'Failed to create video material'),
      );
      res.redirect(`/syllabus/${syllabusId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Get('formCreate/:id')
  async formCreate(
    @Param('id') id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const viewData =
      await this.materialService.getSessionMaterialIndexViewData(id);
    res.render('admin/materi/index', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('formCreate/syllabus/:jenis_file/:syllabusId')
  async formCreateForSyllabus(
    @Param('syllabusId') syllabusId: string,
    @Param('jenis_file') jenis_file: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.materialService.resolveSyllabusCreateForm(
      syllabusId,
      jenis_file,
    );

    if (result.action === 'already_exists') {
      flashToastError(req, 'Material Already Exists', result.message);
      return res.redirect(result.redirectUrl);
    }

    res.render('admin/materi/create', {
      user: req.user,
      ...result.viewData,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('formEdit/:id')
  async formEdit(
    @Param('id') id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const viewData = await this.materialService.getEditFormViewData(id);
    res.render('admin/materi/create', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('admin', 'user', 'super_admin')
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.materialService.findOne(id);
  }

  @Roles('user', 'admin', 'super_admin')
  @Get(':id/download')
  async downloadMaterial(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.materialService.resolveMaterialDownload(id);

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
    return res.redirect('back');
  }

  @Roles('admin', 'user', 'super_admin')
  @Get(':fileType/:sessionId')
  async findMateriByJenisFile(
    @Param('fileType') fileType: FileType,
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
    @Req() req: Request,
    @Query('materialId') materialId?: string,
  ) {
    const result = await this.materialService.resolveSessionMaterialViewer(
      fileType,
      sessionId,
      materialId,
    );

    if (!result) {
      return;
    }

    return res.render(result.view, {
      user: req.user,
      ...result.viewData,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('formCreate/:jenis_file/:sessionId')
  formEditMateri(
    @Param('sessionId') sessionId: string,
    @Param('jenis_file') jenis_file: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.render('admin/materi/create', {
      user: req.user,
      sessionId,
      jenis_file,
    });
  }

  @Roles('admin', 'super_admin')
  @Patch('pdf/:id')
  @UseInterceptors(
    FileInterceptor('file', multerConfigMemoryOnly),
    ValidateFileInterceptor,
  )
  @ValidateFile(UPDATE_PDF_FILE_OPTIONS)
  async updatePdf(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() updateMaterialDto: UpdateMaterialDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.materialService.updatePdfMaterial({
      id,
      dto: updateMaterialDto,
      file,
      uploadedFileUrl: extractUploadedFileUrl(req.body),
    });

    if (result.ok) {
      flashToast(req, 'Changes Saved', 'The PDF material has been updated.');
      return res.redirect(result.redirectPath);
    }

    flashToastError(req, 'Failed to update material', result.message);
    return res.redirect(result.redirectPath);
  }

  @Roles('admin', 'super_admin')
  @Patch('ppt/:id')
  @UseInterceptors(
    FileInterceptor(
      'file',
      createMemoryConfig({ fileTypes: ['ppt'], maxSize: 50 }),
    ),
  )
  async updatePpt(
    @Param('id') id: string,
    @Body() updateMaterialDto: UpdateMaterialDto,
    @Req() req: Request,
    @Res() res: Response,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const result = await this.materialService.updatePptMaterial({
      id,
      dto: updateMaterialDto,
      file,
    });

    if (result.ok) {
      flashToast(req, 'Changes Saved', 'The PPT material has been updated.');
      return res.redirect(result.redirectPath);
    }

    flashToastError(req, 'Failed to update material', result.message);
    return res.redirect(result.redirectPath);
  }

  @Roles('admin', 'super_admin')
  @Patch('video/:id')
  async updateVideo(
    @Param('id') id: string,
    @Body() updateMaterialDto: UpdateMaterialDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.materialService.updateVideoMaterial(
      id,
      updateMaterialDto,
    );

    if (result.ok) {
      flashToast(req, 'Changes Saved', 'The video material has been updated.');
      return res.redirect(result.redirectPath);
    }

    flashToastError(req, 'Failed to update material', result.message);
    return res.redirect(result.redirectPath);
  }

  @Roles('admin', 'super_admin')
  @Delete('syllabus/:materialId/:syllabusId')
  async removeForSyllabus(
    @Param('materialId') materialId: string,
    @Param('syllabusId') syllabusId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.materialService.remove(materialId);
      flashToast(
        req,
        'Material Deleted',
        'The material has been permanently removed.',
      );
      res.redirect(`/syllabus/${syllabusId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to delete material',
        extractMaterialErrorMessage(error, 'Failed to delete material'),
      );
      res.redirect(`/syllabus/${syllabusId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Delete(':materialId/:sessionId')
  async remove(
    @Param('materialId') materialId: string,
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.materialService.remove(materialId);
      flashToast(
        req,
        'Material Deleted',
        'The material has been permanently removed.',
      );
      res.redirect(`/session/${sessionId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to delete material',
        extractMaterialErrorMessage(error, 'Failed to delete material'),
      );
      res.redirect(`/session/${sessionId}`);
    }
  }
}
