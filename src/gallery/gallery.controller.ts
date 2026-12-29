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
  UseFilters,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response, Request } from 'express';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { FileUploadExceptionFilter } from 'src/common/filters/file-upload-exception.filter';
import { MulterErrorInterceptor } from 'src/common/interceptors/multer-error.interceptor';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { flashToast } from 'src/common/utils/toast.util';
import { CreateGalleryDto } from './dto/create-gallery.dto';
import { UpdateGalleryDto } from './dto/update-gallery.dto';
import { GalleryService } from './gallery.service';
import { GalleryUploadBody } from './gallery.types';

const GALLERY_IMAGE_VALIDATION = {
  minWidth: 300,
  maxWidth: 2000,
  minHeight: 300,
  maxHeight: 2000,
  folder: 'program',
  maxSize: 5 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
};

@UseFilters(FileUploadExceptionFilter)
@UseInterceptors(MulterErrorInterceptor)
@Controller('gallery')
export class GalleryController {
  constructor(private readonly galleryService: GalleryService) {}

  @Get()
  async index(@Res() res: Response, @Req() req: Request) {
    const viewData = await this.galleryService.getIndexViewData();

    res.render('super_admin/gallery/index', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('super_admin')
  @Get('formCreate/:categoryId')
  async formCreate(
    @Param('categoryId') categoryId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const viewData =
      await this.galleryService.getCreateFormViewData(categoryId);
    res.render('super_admin/gallery/create', { user: req.user, ...viewData });
  }

  @Roles('super_admin')
  @Post()
  @UseInterceptors(
    FileInterceptor('image', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(GALLERY_IMAGE_VALIDATION)
  async create(
    @Body() createGalleryDto: CreateGalleryDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.galleryService.createWithImage(
      createGalleryDto,
      req.body as GalleryUploadBody,
    );

    if (result.status === 'ok') {
      flashToast(
        req,
        'Gallery Created',
        'The new gallery item has been added to this category.',
      );
    } else {
      req.flash('error', result.message);
    }

    res.redirect(result.redirectUrl);
  }

  @Roles('super_admin')
  @Get('category/:categoryId')
  async findByKategori(
    @Param('categoryId') categoryId: string,
    @Res() res: Response,
  ) {
    const gallery = await this.galleryService.findByKategori(categoryId);
    res.json(gallery);
  }

  @Roles('super_admin')
  @Get('formEdit/:galleryId')
  async formEdit(
    @Param('galleryId') galleryId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const viewData = await this.galleryService.getEditFormViewData(galleryId);

    res.render('super_admin/gallery/edit', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('super_admin')
  @Patch(':id')
  @UseInterceptors(
    FileInterceptor('image', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(GALLERY_IMAGE_VALIDATION)
  async update(
    @Param('id') id: string,
    @Body() updateGalleryDto: UpdateGalleryDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.galleryService.updateWithImage(
      id,
      updateGalleryDto,
      req.body as GalleryUploadBody,
    );

    if (result.status === 'ok') {
      flashToast(req, 'Changes Saved', 'The gallery item has been updated.');
    } else {
      req.flash('error', result.message);
    }

    res.redirect(result.redirectUrl);
  }

  @Roles('super_admin')
  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const isXhr = req.headers['x-requested-with'] === 'XMLHttpRequest';
    const result = await this.galleryService.removeWithAssets(id);

    if (result.status === 'ok') {
      if (isXhr) {
        return res.json({ success: true });
      }

      flashToast(
        req,
        'Gallery Deleted',
        'The gallery item has been permanently removed.',
      );

      return res.redirect(result.redirectUrl);
    }

    if (isXhr) {
      return res.status(400).json({
        success: false,
        message: result.message,
      });
    }

    req.flash('error', result.flashMessage);

    return res.redirect(result.redirectUrl);
  }

  @Roles('super_admin')
  @Get(':id')
  async findOne(@Param('id') id: string, @Res() res: Response) {
    const gallery = await this.galleryService.findOne(id);
    res.json(gallery);
  }
}
