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
import { capabilitiesForCourse } from 'src/courses/program-type';

@UseGuards(AuthenticatedGuard)
@UseFilters(FileUploadExceptionFilter)
@UseInterceptors(MulterErrorInterceptor)
@Controller('portfolio')
export class PortfoliosController {
  constructor(private readonly portfoliosService: PortfoliosService) {}

  /**
   * Tab Portfolio sekarang dimuat per program, jadi halaman tujuan wajib
   * membawa `courseId` program yang sedang dibuka. Tanpa itu setiap penyimpanan
   * melempar student kembali ke program pertama yang ia ikuti, bukan ke
   * program tempat ia sedang menyunting.
   */
  private portfolioRedirectUrl(courseId?: string, isFromProfile?: boolean) {
    if (isFromProfile || !courseId) {
      return '/users/profile?tab=portfolio';
    }
    return `/users/profile?tab=course-portfolio&courseId=${encodeURIComponent(courseId)}`;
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
      const imageUrl = (req.body as { uploadedImageUrls?: string[] })
        ?.uploadedImageUrls?.[0];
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
    const audioUrl = (req.body as { uploadedAudioUrls?: string[] })
      ?.uploadedAudioUrls?.[0];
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
    // Tipe dan ukuran berkas sudah lama dijanjikan keterangan di bawah kotak
    // unggah ("JPG, JPEG, or PNG - max 5MB"), tetapi rute ini tidak
    // memeriksa satu pun: berkas 40MB atau .bmp tetap lolos selama dimensinya
    // pas. Sekarang yang dijanjikan layar dan yang dijaga server sama.
    maxSize: 5 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
    folder: 'portfolio',
  })
  async create(
    @Body() createPortfolioDto: CreatePortfolioDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const isAjax =
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes('application/json'));

    try {
      const contentHtml = this.portfoliosService.ChangeImageEditorJS(
        createPortfolioDto.content,
        '/asset/portfolio/temp',
        '/asset/portfolio/isi',
      );

      createPortfolioDto.content = contentHtml;
      createPortfolioDto.contentHtml = contentHtml;

      const courseId =
        createPortfolioDto.courseId || String(req.params.courseId || '');
      createPortfolioDto.courseId = courseId;
      const body = req.body as {
        uploadedImageUrls?: string[];
        from?: string;
        fromCourse?: unknown;
      };
      createPortfolioDto.image = body.uploadedImageUrls || [];
      if (req.user) {
        createPortfolioDto.userId = req.user.id;
      }
      const newPortfolio =
        await this.portfoliosService.create(createPortfolioDto);

      if (isAjax) {
        return res.status(201).json({
          success: true,
          message: 'Portfolio successfully created',
          data: newPortfolio,
        });
      }

      const isFromProfile =
        body.from === 'portfolio' ||
        req.query.from === 'portfolio' ||
        (!body.fromCourse && !req.params.courseId);

      flashToast(
        req,
        'Portfolio created',
        'Your project is now in your portfolio list.',
      );
      res.redirect(this.portfolioRedirectUrl(courseId, isFromProfile));
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to upload portofolios';
      if (isAjax) {
        return res.status(400).json({
          success: false,
          message,
        });
      }

      flashToastError(
        req,
        'Upload failed',
        error instanceof Error
          ? error.message
          : 'The image could not be uploaded. Please try again.',
      );
      const body = req.body as { from?: string; fromCourse?: unknown };
      const isFromProfile =
        body.from === 'portfolio' ||
        req.query.from === 'portfolio' ||
        (!body.fromCourse && !req.params.courseId);
      res.redirect(
        this.portfolioRedirectUrl(createPortfolioDto.courseId, isFromProfile),
      );
    }
  }

  @Roles('user')
  @Get('myportfolio/:userId')
  async myPortfolio(
    @Req() req: Request,
    @Res() res: Response,
    @Param('userId') userId: string,
  ) {
    const [category, courseType] = await Promise.all([
      this.portfoliosService.findCategoryMyPortfolio(userId),
      this.portfoliosService.findCourseTypes(),
    ]);
    // const portfolio = await this.portfoliosService.findByUser(userId);
    res.render('user/myportfolio', {
      user: req.user,
      // portfolio,
      category,
      courseType,
    });
  }

  @Roles('user')
  @Get(['formCreate', 'formCreate/:courseId'])
  async formCreate(
    @Param('courseId') courseId: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const userId = req.user?.id;
    const isFromCourse = Boolean(courseId);
    let course: Awaited<
      ReturnType<PortfoliosService['findCourseForPortfolio']>
    > = null;
    if (courseId) {
      if (userId) {
        const existing =
          await this.portfoliosService.findPortfolioByUserAndCourse(
            userId,
            String(courseId),
          );
        if (existing) {
          return res.redirect(`/portfolio/formEdit/${existing.id}`);
        }
      }
      course = await this.portfoliosService.findCourseForPortfolio(
        String(courseId),
      );
    }
    // Hanya program yang benar-benar sudah diselesaikan DAN belum memiliki portfolio
    // yang boleh dipilih saat create dari my portfolio.
    const courses =
      userId && !isFromCourse
        ? await this.portfoliosService.findCompletedCoursesWithoutPortfolio(
            userId,
          )
        : [];

    res.render('user/portofolios/create', {
      user: req.user,
      isFromCourse,
      courseId,
      course,
      courses,
      bareShell: true,
    });
  }

  @Roles('user')
  @Get('fragment')
  async fragment(
    @Req() req: Request,
    @Res() res: Response,
    @Query('courseId') courseId?: string,
  ) {
    const userId = req.user?.id;
    if (!userId || !courseId) {
      return res.send('');
    }

    // Galeri ini menampilkan karya SETIAP student di program tersebut, jadi
    // program yang boleh dibuka dibatasi ke yang benar-benar diikuti pemanggil.
    // Tanpa baris ini `?courseId=` bisa diisi program mana saja.
    if (!(await this.portfoliosService.isEnrolledInCourse(userId, courseId))) {
      return res.send('');
    }

    return res.render(
      'partials/user/sidebar_user_profile/my_portofolio/index',
      {
        // Satu berkas JSON untuk seluruh panel. Partial ini dimuat lewat
        // loadCourseFragment yang menempelkannya dengan `innerHTML`, dan skrip
        // yang disisipkan begitu TIDAK dieksekusi - jadi data tidak boleh lewat
        // `window.x = ...` di dalam partial. `jsonSafe` menutup lubang `</script>`
        // di dalam teks portfolio.
        portfolioData: {
          currentUserId: userId,
          // Tombol Create Portfolio hanya muncul setelah student menyelesaikan
          // seluruh week atau syllabus di program ini (user_courses.progress = true).
          canCreatePortfolio: await this.portfoliosService.hasCompletedLearning(
            userId,
            String(courseId),
          ),
          course: await this.portfoliosService.findCourseForPortfolio(
            String(courseId),
          ),
          items: await this.portfoliosService.findByCourse(
            String(courseId),
            userId,
          ),
        },
        layout: false,
      },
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
    // Halaman formulir ikut dijaga, bukan hanya aksi simpannya: tanpa ini
    // student lain tetap bisa membuka formulir edit karya orang lain hanya
    // dengan menebak URL-nya, walau saving-nya nanti ditolak.
    const portfolio = await this.portfoliosService.findOwnedOne(
      portfolioId,
      req.user?.id,
    );
    const isFromCourse = Boolean(courseId);
    const resolvedCourseId = courseId || portfolio.course?.id;
    res.render('user/portofolios/edit', {
      user: req.user,
      portfolio,
      isFromCourse,
      courseId: resolvedCourseId,
      bareShell: true,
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
      const portfolio = await this.portfoliosService.findOne(portofolioId);
      const isFromCourse = Boolean(courseId);
      const resolvedCourseId = courseId || portfolio.course?.id;
      const courseCaps = capabilitiesForCourse(portfolio.course);
      return res.render('user/portofolios/detail', {
        user: req.user,
        portfolio,
        courseCaps,
        isFromCourse,
        courseId: resolvedCourseId,
        bareShell: true,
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
    const isAjax =
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes('application/json'));

    try {
      const oldPortfolio = await this.portfoliosService.findOwnedOne(
        portfolioId,
        req.user?.id,
      );

      if (updatePortfolioDto.content) {
        const finalHtml = this.portfoliosService.ChangeImageEditorJS(
          updatePortfolioDto.content,
          '/asset/portfolio/temp',
          '/asset/portfolio/isi',
        );
        updatePortfolioDto.content = finalHtml;
        updatePortfolioDto.contentHtml = finalHtml;

        await this.portfoliosService.cleanupRemovedContentImages(
          oldPortfolio.content,
          finalHtml,
        );
      }

      // Gambar lama yang dipertahankan dikirim lewat `keepImages`, bukan
      // `image`: nama `image` dipakai juga oleh berkas yang diunggah, dan pada
      // multipart keduanya bertabrakan - form edit lama mengirimnya sebagai
      // `image[]` sehingga tidak pernah terbaca DTO, dan setiap penyimpanan
      // menghapus seluruh gambar lamanya. `image` tetap dibaca sebagai
      // cadangan untuk pemanggil lama.
      interface PortfolioUpdateBody {
        keepImages?: string | string[];
        'keepImages[]'?: string | string[];
        uploadedImageUrls?: string[];
      }
      const b = req.body as PortfolioUpdateBody;
      const rawKeep =
        b.keepImages ?? b['keepImages[]'] ?? updatePortfolioDto.image ?? [];
      const keptImages = (Array.isArray(rawKeep) ? rawKeep : [rawKeep]).filter(
        (url): url is string => typeof url === 'string' && url.length > 0,
      );
      const combineImage = [...keptImages, ...(b.uploadedImageUrls || [])];
      const newImageUrls = await this.portfoliosService.deleteUnusedImages(
        oldPortfolio.image,
        combineImage,
      );

      const updateData = {
        title: updatePortfolioDto.title,
        description: updatePortfolioDto.description,
        // `link` sempat tidak ikut di sini, jadi menyunting portfolio tidak
        // pernah bisa mengubah tautan proyeknya.
        link: updatePortfolioDto.link,
        image: newImageUrls,
        content: updatePortfolioDto.content,
        contentHtml: updatePortfolioDto.contentHtml,
      };

      await this.portfoliosService.update(portfolioId, updateData);

      if (isAjax) {
        return res.status(200).json({
          success: true,
          message: 'Portfolio successfully updated',
        });
      }

      const body = req.body as { from?: string };
      const isFromProfile =
        body.from === 'portfolio' || req.query.from === 'portfolio';

      flashToast(req, 'Portfolio updated', 'Your changes have been saved.');
      return res.redirect(this.portfolioRedirectUrl(courseId, isFromProfile));
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to update portfolio';
      if (isAjax) {
        return res.status(400).json({
          success: false,
          message,
        });
      }

      flashToastError(req, 'Portfolio not saved', message);
      const body = req.body as { from?: string };
      const isFromProfile =
        body.from === 'portfolio' || req.query.from === 'portfolio';
      return res.redirect(this.portfolioRedirectUrl(courseId, isFromProfile));
    }
  }

  @Roles('user', 'admin', 'super_admin')
  @Delete(':portfolioId/:courseId')
  async remove(
    @Param('portfolioId') portfolioId: string,
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const isAjax =
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes('application/json'));

    const isPrivileged =
      req.user?.role === 'admin' || req.user?.role === 'super_admin';

    try {
      const portfolio = isPrivileged
        ? await this.portfoliosService.findOne(portfolioId)
        : await this.portfoliosService.findOwnedOne(portfolioId, req.user?.id);
      for (const imageUrl of portfolio.image ?? []) {
        await this.portfoliosService.deleteFile(imageUrl);
      }
      await this.portfoliosService.remove(portfolio);

      if (isAjax) {
        return res.status(200).json({
          success: true,
          message: 'Portfolio successfully deleted',
        });
      }

      flashToast(req, 'Portfolio deleted', 'The portfolio has been removed.');
      if (isPrivileged) {
        return res.redirect(`/program/detail/program/admin/${courseId}`);
      }
      res.redirect(this.portfolioRedirectUrl(courseId));
    } catch (error: unknown) {
      const err = error as Error;
      if (isAjax) {
        return res.status(400).json({
          success: false,
          message: err.message || 'Failed to delete portfolio',
        });
      }

      flashToastError(
        req,
        'Portfolio not deleted',
        err.message || 'Please try again in a moment.',
      );
      if (isPrivileged) {
        return res.redirect(`/program/detail/program/admin/${courseId}`);
      }
      res.redirect(this.portfolioRedirectUrl(courseId));
    }
  }
}
