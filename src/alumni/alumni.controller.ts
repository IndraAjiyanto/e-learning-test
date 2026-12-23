import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Res,
  Req,
  UseInterceptors,
  UploadedFile,
  UseGuards,
  UseFilters,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { FileUploadExceptionFilter } from 'src/common/filters/file-upload-exception.filter';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { MulterErrorInterceptor } from 'src/common/interceptors/multer-error.interceptor';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { flashToast } from 'src/common/utils/toast.util';
import { AlumniService } from './alumni.service';
import { AlumniUploadBody } from './alumni.types';
import { CreateAlumnusDto } from './dto/create-alumnus.dto';
import { UpdateAlumnusDto } from './dto/update-alumnus.dto';
import { extractAlumniErrorMessage } from './mappers/alumni.mapper';

const ALUMNI_IMAGE_VALIDATION = {
  maxSize: 5 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
  folder: 'alumni',
};

@UseGuards(AuthenticatedGuard)
@UseFilters(FileUploadExceptionFilter)
@UseInterceptors(MulterErrorInterceptor)
@Controller('alumni')
export class AlumniController {
  constructor(private readonly alumniService: AlumniService) {}

  @Roles('super_admin')
  @Post(':courseId')
  @UseInterceptors(
    FileInterceptor('profile', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(ALUMNI_IMAGE_VALIDATION)
  async create(
    @Param('courseId') courseId: string,
    @Body() createAlumnusDto: CreateAlumnusDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.alumniService.createWithProfile(
        createAlumnusDto,
        req.body as AlumniUploadBody,
        courseId,
      );
      flashToast(
        req,
        'Alumni Created',
        'The new alumni has been added to this program.',
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractAlumniErrorMessage(error, 'Alumni failed to create'),
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    }
  }

  @Roles('super_admin')
  @Post('create/:categoryId')
  @UseInterceptors(
    FileInterceptor('profile', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(ALUMNI_IMAGE_VALIDATION)
  async createAlumni(
    @Param('categoryId') categoryId: string,
    @Body() createAlumnusDto: CreateAlumnusDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.alumniService.createWithProfile(
        createAlumnusDto,
        req.body as AlumniUploadBody,
      );
      flashToast(
        req,
        'Alumni Created',
        'The new alumni has been added to this category.',
      );
      res.redirect(`/category/${categoryId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractAlumniErrorMessage(error, 'Alumni failed to create'),
      );
      res.redirect(`/category/${categoryId}`);
    }
  }

  @Roles('super_admin')
  @Get('formCreate/:courseId')
  formCreate(
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    res.render('super_admin/alumni/create', { user: req.user, courseId });
  }

  @Roles('super_admin')
  @Get('category/formCreate/:categoryId')
  async formCreateByKategori(
    @Param('categoryId') categoryId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const viewData =
      await this.alumniService.getCreateByCategoryFormViewData(categoryId);
    res.render('super_admin/alumni/createAlumni', {
      user: req.user,
      categoryId,
      ...viewData,
    });
  }

  @Roles('super_admin')
  @Get('formEdit/:alumniId')
  async formEdit(
    @Param('alumniId') alumniId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const alumni = await this.alumniService.findOne(alumniId);
    res.render('super_admin/alumni/edit', { user: req.user, alumni });
  }

  @Roles('super_admin')
  @Get('category/formEdit/:alumniId')
  async formEditAlumni(
    @Param('alumniId') alumniId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const viewData =
      await this.alumniService.getEditByCategoryFormViewData(alumniId);
    res.render('super_admin/alumni/editAlumni', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('super_admin')
  @Patch(':alumniId/:courseId')
  @UseInterceptors(
    FileInterceptor('profile', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(ALUMNI_IMAGE_VALIDATION)
  async update(
    @UploadedFile() profile: Express.Multer.File,
    @Param('alumniId') alumniId: string,
    @Param('courseId') courseId: string,
    @Body() updateAlumnusDto: UpdateAlumnusDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.alumniService.updateWithProfile(
        alumniId,
        updateAlumnusDto,
        Boolean(profile),
        req.body as AlumniUploadBody,
      );
      flashToast(
        req,
        'Changes Saved',
        'The alumni information has been updated.',
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractAlumniErrorMessage(error, 'Alumni failed to update'),
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    }
  }

  @Roles('super_admin')
  @Patch('category/:alumniId/:categoryId')
  @UseInterceptors(
    FileInterceptor('profile', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(ALUMNI_IMAGE_VALIDATION)
  async updateAlumni(
    @UploadedFile() profile: Express.Multer.File,
    @Param('alumniId') alumniId: string,
    @Param('categoryId') categoryId: string,
    @Body() updateAlumnusDto: UpdateAlumnusDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.alumniService.updateWithProfile(
        alumniId,
        updateAlumnusDto,
        Boolean(profile),
        req.body as AlumniUploadBody,
      );
      flashToast(
        req,
        'Changes Saved',
        'The alumni information has been updated.',
      );
      res.redirect(`/category/${categoryId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractAlumniErrorMessage(error, 'Alumni failed to update'),
      );
      res.redirect(`/category/${categoryId}`);
    }
  }

  @Get('filter')
  async filterAlumni(@Req() req: Request, @Res() res: Response) {
    try {
      const result = await this.alumniService.getFilteredAlumniResponse(
        req.query,
      );
      res.json(result);
    } catch (error: unknown) {
      res
        .status(500)
        .json({ error: extractAlumniErrorMessage(error, 'Filter failed') });
    }
  }

  @Roles('super_admin')
  @Delete(':alumniId/:courseId')
  async remove(
    @Param('alumniId') alumniId: string,
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.alumniService.removeWithAssets(alumniId);
      flashToast(
        req,
        'Alumni Removed',
        'The alumni has been removed from this program.',
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractAlumniErrorMessage(error, 'Alumni failed to remove'),
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    }
  }

  @Roles('super_admin')
  @Delete('category/:alumniId/:categoryId')
  async removeAlumni(
    @Param('alumniId') alumniId: string,
    @Param('categoryId') categoryId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.alumniService.removeWithAssets(alumniId);
      flashToast(
        req,
        'Alumni Deleted',
        'The alumni has been permanently removed.',
      );
      res.redirect(`/category/${categoryId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractAlumniErrorMessage(error, 'Alumni failed to remove'),
      );
      res.redirect(`/category/${categoryId}`);
    }
  }
}
