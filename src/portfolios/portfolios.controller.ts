import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  UseGuards,
  Req,
  Res,
  UseInterceptors,
  Delete,
  Query,
  UseFilters,
} from '@nestjs/common';
import { PortfoliosService } from './portfolios.service';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Request, Response } from 'express';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { ValidateAudioInterceptor } from 'src/common/interceptors/validate-audio.interceptor';
import { ValidateAudio } from 'src/common/decorators/validate-audio.decorator';
import { UpdatePortfolioDto } from './dto/update-portfolio.dto';
import { FileUploadExceptionFilter } from 'src/common/filters/file-upload-exception.filter';
import { MulterErrorInterceptor } from 'src/common/interceptors/multer-error.interceptor';
import {
  PortfolioCreateBody,
  PortfolioUpdateBody,
  PortfolioUploadBody,
} from './portfolios.types';

@UseGuards(AuthenticatedGuard)
@UseFilters(FileUploadExceptionFilter)
@UseInterceptors(MulterErrorInterceptor)
@Controller('portfolio')
export class PortfoliosController {
  constructor(private readonly portfoliosService: PortfoliosService) {}

  private isAjaxRequest(req: Request): boolean {
    return Boolean(
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes('application/json')),
    );
  }

  @Roles('user')
  @Post('upload-image')
  @UseInterceptors(
    FileInterceptor('image', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
    folder: 'portfolio/temp',
    skipTransformation: true,
  })
  uploadImage(@Res() res: Response, @Req() req: Request) {
    try {
      const imageUrl = this.portfoliosService.getUploadedImageUrl(
        req.body as PortfolioUploadBody,
      );
      res.json({ success: 1, file: { url: imageUrl } });
    } catch (error: unknown) {
      const err = error as Error;
      flashToastError(
        req,
        'Portfolio not saved',
        err.message || 'Please try again in a moment.',
      );
      res.redirect('/portfolios');
    }
  }

  @Roles('user')
  @Post('upload-audio')
  @UseInterceptors(
    FileInterceptor('audio', multerConfigMemoryOnly),
    ValidateAudioInterceptor,
  )
  @ValidateAudio({ folder: 'portfolio/temp' })
  uploadAudio(@Res() res: Response, @Req() req: Request) {
    const audioUrl = this.portfoliosService.getUploadedAudioUrl(
      req.body as PortfolioUploadBody,
    );
    if (!audioUrl) {
      return res.status(400).json({
        success: 0,
        message: 'Audio upload failed',
      });
    }
    return res.json({ success: 1, file: { url: audioUrl } });
  }

  @Roles('user')
  @Post(['create', 'create/:courseId'])
  @UseInterceptors(
    FilesInterceptor('image', 100, multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    minWidth: 1900,
    maxWidth: 1920,
    minHeight: 1000,
    maxHeight: 1080,
    // Tipe dan ukuran berkas dijaga sama dengan keterangan unggah
    // ("JPG, JPEG, or PNG - max 5MB").
    maxSize: 5 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
    folder: 'portfolio',
  })
  async create(
    @Body() createPortfolioDto: CreatePortfolioDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const isAjax = this.isAjaxRequest(req);
    const result = await this.portfoliosService.createFromRequest({
      dto: createPortfolioDto,
      body: req.body as PortfolioCreateBody,
      paramCourseId: req.params.courseId
        ? String(req.params.courseId)
        : undefined,
      queryFrom: req.query.from,
      userId: req.user?.id,
    });

    if (result.status === 'ok') {
      if (isAjax) {
        return res.status(201).json({
          success: true,
          message: 'Portfolio successfully created',
          data: result.data,
        });
      }
      flashToast(
        req,
        'Portfolio created',
        'Your project is now in your portfolio list.',
      );
      return res.redirect(result.redirectUrl);
    }

    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: result.message,
      });
    }
    flashToastError(req, 'Upload failed', result.toastMessage);
    return res.redirect(result.redirectUrl);
  }

  @Roles('user')
  @Get('myportfolio/:userId')
  async myPortfolio(
    @Req() req: Request,
    @Res() res: Response,
    @Param('userId') userId: string,
  ) {
    const viewData =
      await this.portfoliosService.getMyPortfolioViewData(userId);
    res.render('user/myportfolio', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('user')
  @Get(['formCreate', 'formCreate/:courseId'])
  async formCreate(
    @Param('courseId') courseId: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.portfoliosService.resolveFormCreatePage(
      req.user?.id,
      courseId,
    );
    if (result.status === 'redirect') {
      return res.redirect(result.redirectUrl);
    }
    return res.render('user/portofolios/create', {
      user: req.user,
      ...result.data,
    });
  }

  @Roles('user')
  @Get('fragment')
  async fragment(
    @Req() req: Request,
    @Res() res: Response,
    @Query('courseId') courseId?: string,
  ) {
    const viewData = await this.portfoliosService.getFragmentData(
      req.user?.id,
      courseId,
    );
    if (!viewData) {
      return res.send('');
    }
    return res.render(
      'partials/user/sidebar_user_profile/my_portofolio/index',
      viewData,
    );
  }

  @Roles('user')
  @Get(['formEdit/:portfolioId', 'formEdit/:portfolioId/:courseId'])
  async formEdit(
    @Param('portfolioId') portfolioId: string,
    @Param('courseId') courseId: string | undefined,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const viewData = await this.portfoliosService.getFormEditViewData(
      portfolioId,
      req.user?.id,
      courseId,
    );
    res.render('user/portofolios/edit', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('user')
  @Get([
    'detail/:portofolioId',
    'detail/:portofolioId/:courseId',
    ':portofolioId/:courseId',
  ])
  async findOne(
    @Param('portofolioId') portofolioId: string,
    @Param('courseId') courseId: string | undefined,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const viewData = await this.portfoliosService.getDetailViewData(
        portofolioId,
        courseId,
      );
      return res.render('user/portofolios/detail', {
        user: req.user,
        ...viewData,
      });
    } catch {
      flashToastError(
        req,
        'Portfolio not found',
        'The requested portfolio could not be found.',
      );
      return res.redirect('/users/profile?tab=portfolio');
    }
  }

  @Roles('user')
  @Patch(':portfolioId/:courseId')
  @UseInterceptors(
    FilesInterceptor('image', 10, multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    minWidth: 1900,
    maxWidth: 1920,
    minHeight: 1000,
    maxHeight: 1080,
    maxSize: 5 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
    folder: 'portfolio',
  })
  async update(
    @Param('portfolioId') portfolioId: string,
    @Param('courseId') courseId: string,
    @Body() updatePortfolioDto: UpdatePortfolioDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const isAjax = this.isAjaxRequest(req);
    const result = await this.portfoliosService.updateFromRequest({
      portfolioId,
      courseId,
      dto: updatePortfolioDto,
      body: req.body as PortfolioUpdateBody,
      queryFrom: req.query.from,
      userId: req.user?.id,
    });

    if (result.status === 'ok') {
      if (isAjax) {
        return res.status(200).json({
          success: true,
          message: 'Portfolio successfully updated',
        });
      }
      flashToast(req, 'Portfolio updated', 'Your changes have been saved.');
      return res.redirect(result.redirectUrl);
    }

    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: result.message,
      });
    }
    flashToastError(req, 'Portfolio not saved', result.message);
    return res.redirect(result.redirectUrl);
  }

  @Roles('user', 'admin', 'super_admin')
  @Delete(':portfolioId/:courseId')
  async remove(
    @Param('portfolioId') portfolioId: string,
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const isAjax = this.isAjaxRequest(req);
    const result = await this.portfoliosService.removeFromRequest({
      portfolioId,
      courseId,
      userId: req.user?.id,
      userRole: req.user?.role,
    });

    if (result.status === 'ok') {
      if (isAjax) {
        return res.status(200).json({
          success: true,
          message: 'Portfolio successfully deleted',
        });
      }
      flashToast(req, 'Portfolio deleted', 'The portfolio has been removed.');
      return res.redirect(result.redirectUrl);
    }

    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: result.message,
      });
    }
    flashToastError(req, 'Portfolio not deleted', result.toastMessage);
    return res.redirect(result.redirectUrl);
  }
}
