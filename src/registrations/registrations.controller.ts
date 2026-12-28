import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  UseGuards,
  UseInterceptors,
  Res,
  Req,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { CreateRegistrationsDto } from './dto/create-registrations.dto';
import { UpdateRegistrationsDto } from './dto/update-registrations.dto';
import { RegistrationsService } from './registrations.service';
import { RegistrationSubmitBody } from './registrations.types';

const REGISTRATION_IMAGE_VALIDATION = {
  maxSize: 5 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
  folder: 'registration',
};

@UseGuards(AuthenticatedGuard)
@Controller('registration')
export class RegistrationsController {
  constructor(private readonly registrationsService: RegistrationsService) {}

  private isJsonRequest(req: Request, includeContentType = false): boolean {
    return (
      Boolean(req.xhr) ||
      Boolean(req.headers.accept?.includes('application/json')) ||
      (includeContentType &&
        Boolean(req.headers['content-type']?.includes('application/json'))) ||
      req.headers['x-requested-with'] === 'XMLHttpRequest'
    );
  }

  @Roles('user')
  @Post(':userId/:courseId')
  @UseInterceptors(
    FileInterceptor('file', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(REGISTRATION_IMAGE_VALIDATION)
  async create(
    @Param('userId') userId: string,
    @Param('courseId') courseId: string,
    @Body() createRegistrationDto: CreateRegistrationsDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const isJson = this.isJsonRequest(req);
    const result = await this.registrationsService.submitRegistration(
      userId,
      courseId,
      createRegistrationDto,
      req.body as RegistrationSubmitBody,
    );

    switch (result.status) {
      case 'invalid_phone':
        if (isJson) {
          return res
            .status(400)
            .json({ success: false, message: result.message });
        }
        req.flash('error', result.message);
        return res.redirect('back');

      case 'already_registered':
        if (isJson) {
          return res
            .status(400)
            .json({ success: false, message: result.jsonMessage });
        }
        req.flash('info', result.flashMessage);
        return res.redirect(result.redirectUrl);

      case 'not_found':
        if (isJson) {
          return res
            .status(400)
            .json({ success: false, message: result.jsonMessage });
        }
        req.flash('error', result.flashMessage);
        return res.redirect(result.redirectUrl);

      case 'error':
        if (isJson) {
          return res
            .status(400)
            .json({ success: false, message: result.message });
        }
        req.flash('error', result.message);
        return res.redirect(result.redirectUrl);

      case 'ok':
        if (isJson) {
          return res.status(200).json({
            success: true,
            message: result.message,
            redirectUrl: result.redirectUrl,
          });
        }
        req.flash('success', result.message);
        return res.redirect(result.redirectUrl);
    }
  }

  @Roles('super_admin')
  @Get()
  async findAll() {
    return await this.registrationsService.findAll();
  }

  @Roles('super_admin')
  @Patch(':proses/:pendaftaranId')
  async update(
    @Param('pendaftaranId') registrationId: string,
    @Param('proses') processStatus: string,
    @Body() updateRegistrationDto: UpdateRegistrationsDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const isJson = this.isJsonRequest(req, true);
    const result = await this.registrationsService.updateProcessStatus(
      registrationId,
      processStatus,
      updateRegistrationDto,
    );

    switch (result.status) {
      case 'not_found':
        if (isJson) {
          return res
            .status(404)
            .json({ success: false, message: result.message });
        }
        return res.redirect(result.redirectUrl);

      case 'quota_full':
      case 'error':
        if (isJson) {
          return res
            .status(400)
            .json({ success: false, message: result.message });
        }
        req.flash('error', result.message);
        return res.redirect(result.redirectUrl);

      case 'ok':
        req.flash('success', result.message);
        if (isJson) {
          return res
            .status(200)
            .json({ success: true, message: result.message });
        }
        return res.redirect(result.redirectUrl);

      case 'ignored':
        return;
    }
  }
}
