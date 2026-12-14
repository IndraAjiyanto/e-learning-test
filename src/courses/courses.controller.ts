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
  UseFilters,
  Query,
  ValidationPipe,
  BadRequestException,
  NotFoundException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { CoursesService } from './courses.service';
import { UsersService } from 'src/users/users.service';
import {
  capabilitiesFor,
  capabilitiesForCourse,
  certificateTemplateForCourse,
} from './program-type';
import { CourseStatus } from 'src/entities/types/course-status';
import { REFERAL_SOURCES } from 'src/entities/types/referal-source';
import { CreateCoursesDto } from './dto/create-courses.dto';
import { UpdateCoursesDto } from './dto/update-courses.dto';
import {
  mapCreateProgram,
  mapUpdateProgram,
} from './mappers/create-course.mapper';
import { Request, Response } from 'express';
import { Roles } from 'src/common/decorators/roles.decorator';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { FileInterceptor } from '@nestjs/platform-express';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { ValidateAudio } from 'src/common/decorators/validate-audio.decorator';
import { ValidateAudioInterceptor } from 'src/common/interceptors/validate-audio.interceptor';
import { FileUploadExceptionFilter } from 'src/common/filters/file-upload-exception.filter';
import { MulterErrorInterceptor } from 'src/common/interceptors/multer-error.interceptor';
import { FinalAssignmentService } from 'src/final_assignment/final_assignment.service';
import { PaymentSettingsService } from 'src/payment-settings/payment-settings.service';
import { PortfoliosService } from 'src/portfolios/portfolios.service';
import { DenyRoles } from 'src/common/decorators/deny-roles.decorator';

@UseFilters(FileUploadExceptionFilter)
@UseInterceptors(MulterErrorInterceptor)
@Controller('program')
export class CoursesController {
  constructor(
    private readonly coursesService: CoursesService,
    private readonly usersService: UsersService,
    private readonly finalAssignmentService: FinalAssignmentService,
    private readonly paymentSettingsService: PaymentSettingsService,
    private readonly portfoliosService: PortfoliosService,
  ) {}

  private readonly createValidationPipe = new ValidationPipe({
    whitelist: true,
    transform: true,
  });

  private async buildCreateDto(
    body: Record<string, unknown>,
    user: Express.User | undefined,
  ) {
    const dto = mapCreateProgram(body, user);
    // Validasi kontrak domain (field asing dibuang via whitelist).
    await this.createValidationPipe.transform(dto, {
      type: 'body',
      metatype: CreateCoursesDto,
      data: '',
    });
    if (
      capabilitiesFor(dto.programType).hasScheduleAndLocation &&
      (!dto.startDate || !dto.endDate)
    ) {
      throw new BadRequestException('Start date and end date are required');
    }
    return dto;
  }

  @Roles('admin', 'super_admin')
  @Post()
  @UseInterceptors(
    FileInterceptor('image', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    minWidth: 1900,
    maxWidth: 1920,
    minHeight: 1000,
    maxHeight: 1080,
    folder: 'program',
    maxSize: 10 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
  })
  async create(
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const dto = await this.buildCreateDto(body, req.user);
      const course = await this.coursesService.create(dto);
      const mentorIds =
        req.user!.role === 'super_admin'
          ? (dto.mentoringsIds && dto.mentoringsIds.length
              ? dto.mentoringsIds
              : dto.mentoringsId
                ? [dto.mentoringsId]
                : [])
          : [
              req.user!.id,
              ...(dto.mentoringsIds || []),
              ...(dto.mentoringsId ? [dto.mentoringsId] : []),
            ];
      if (mentorIds.length > 0) {
        await this.coursesService.syncMentorings(mentorIds, course.id);
      }
      flashToast(
        req,
        'Program Created',
        'The new program has been added successfully.',
      );
      res.redirect('/program');
    } catch (error: unknown) {
      const resp =
        error && typeof error === 'object' && 'getResponse' in error
          ? (
              error as { getResponse: () => { message?: string | string[] } }
            ).getResponse()
          : undefined;
      const messages = resp?.message;
      const errorMessage = Array.isArray(messages)
        ? messages.join(', ')
        : error instanceof Error
          ? error.message
          : 'program failed created';
      req.flash('error', errorMessage);
      res.redirect('/program');
    }
  }

  @Roles('admin', 'super_admin', 'user')
  @Post('upload-image')
  @UseInterceptors(
    FileInterceptor('image', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    allowedTypes: [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/gif',
    ],
    folder: 'course',
    maxSize: 10 * 1024 * 1024,
    skipTransformation: true,
  })
  uploadImage(@Res() res: Response, @Req() req: Request) {
    try {
      const uploadedUrls = (req.body as { uploadedImageUrls?: string[] })
        ?.uploadedImageUrls;
      const imageUrl = uploadedUrls?.[0];
      if (!imageUrl) {
        return res
          .status(400)
          .json({ success: 0, message: 'Image upload failed' });
      }
      return res.json({ success: 1, file: { url: imageUrl } });
    } catch (error: unknown) {
      return res.status(500).json({
        success: 0,
        message: error instanceof Error ? error.message : 'Image upload failed',
      });
    }
  }

  @Roles('admin', 'super_admin', 'user')
  @Post('upload-audio')
  @UseInterceptors(
    FileInterceptor('audio', multerConfigMemoryOnly),
    ValidateAudioInterceptor,
  )
  @ValidateAudio({ folder: 'course' })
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

  @Roles('admin', 'super_admin', 'user')
  @Post('fetch-image')
  fetchImage(@Body() body: { url?: string }, @Res() res: Response) {
    if (!body?.url) {
      return res
        .status(400)
        .json({ success: 0, message: 'No image URL provided' });
    }
    return res.json({
      success: 1,
      file: {
        url: body.url,
      },
    });
  }

  @Roles('admin', 'super_admin', 'user')
  @Get('fetch-link')
  fetchLink(@Query('url') url: string, @Res() res: Response) {
    const rawUrl = url || '';
    let title = rawUrl;
    try {
      if (rawUrl) {
        title = new URL(rawUrl).hostname;
      }
    } catch {
      // ignore invalid URL
    }

    return res.json({
      success: 1,
      link: rawUrl,
      meta: {
        title,
        description: '',
        image: { url: '' },
      },
    });
  }

  @Roles('super_admin')
  @Post('delete-all')
  async removeAllPost(
    @Body('redirectUrl') redirectUrl: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const wantsJson =
      req.xhr ||
      (req.headers.accept &&
        req.headers.accept.includes('application/json') &&
        !req.headers.accept.includes('text/html'));

    try {
      const result = await this.coursesService.removeAll();
      if (wantsJson) {
        return res.json({
          success: true,
          message: `Successfully deleted all programs (${result.count} data).`,
          count: result.count,
        });
      }
      flashToast(
        req,
        'Deleted Successfully',
        `Successfully deleted all programs (${result.count} data).`,
      );
      return res.redirect(redirectUrl || req.header('Referer') || '/program');
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to delete all programs';
      if (wantsJson) {
        return res.status(400).json({
          success: false,
          message: msg,
        });
      }
      flashToastError(req, 'Failed to Delete', msg);
      return res.redirect(redirectUrl || req.header('Referer') || '/program');
    }
  }

  @Roles('super_admin')
  @Delete('delete-all')
  async removeAllDelete(
    @Body('redirectUrl') redirectUrl: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.removeAllPost(redirectUrl, req, res);
  }

  @Roles('super_admin')
  @Post('bulk-delete')
  async removeManyPost(
    @Body('ids') rawIds: any,
    @Body('redirectUrl') redirectUrl: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const wantsJson =
      req.xhr ||
      (req.headers.accept &&
        req.headers.accept.includes('application/json') &&
        !req.headers.accept.includes('text/html'));

    let ids: string[] = [];
    if (Array.isArray(rawIds)) {
      ids = rawIds.map(String).filter(Boolean);
    } else if (typeof rawIds === 'string' && rawIds.trim()) {
      try {
        const parsed = JSON.parse(rawIds);
        if (Array.isArray(parsed)) ids = parsed.map(String).filter(Boolean);
        else
          ids = rawIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
      } catch {
        ids = rawIds
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    try {
      const result = await this.coursesService.removeMany(ids);
      if (wantsJson) {
        return res.json({
          success: true,
          message: `Successfully deleted ${result.count} selected program(s).`,
          count: result.count,
        });
      }
      flashToast(
        req,
        'Deleted Successfully',
        `Successfully deleted ${result.count} selected program(s).`,
      );
      return res.redirect(redirectUrl || req.header('Referer') || '/program');
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to delete selected programs';
      if (wantsJson) {
        return res.status(400).json({
          success: false,
          message: msg,
        });
      }
      flashToastError(req, 'Failed to Delete', msg);
      return res.redirect(redirectUrl || req.header('Referer') || '/program');
    }
  }

  @Roles('super_admin')
  @Delete('bulk-delete')
  async removeManyDelete(
    @Body('ids') rawIds: any,
    @Body('redirectUrl') redirectUrl: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.removeManyPost(rawIds, redirectUrl, req, res);
  }

  @Roles('admin', 'super_admin')
  @Post(':categoryId')
  @UseInterceptors(
    FileInterceptor('image', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    minWidth: 1900,
    maxWidth: 1920,
    minHeight: 1000,
    maxHeight: 1080,
    folder: 'program',
    maxSize: 10 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
  })
  async createKelas(
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
    @Req() req: Request,
    @Param('categoryId', new ParseUUIDPipe({ optional: true }))
    categoryId: string,
  ) {
    try {
      body.categoryId = categoryId;
      const dto = await this.buildCreateDto(body, req.user);
      dto.categoryId = categoryId;
      const course = await this.coursesService.create(dto);
      const mentorIds =
        req.user!.role === 'super_admin'
          ? (dto.mentoringsIds && dto.mentoringsIds.length
              ? dto.mentoringsIds
              : dto.mentoringsId
                ? [dto.mentoringsId]
                : [])
          : [
              req.user!.id,
              ...(dto.mentoringsIds || []),
              ...(dto.mentoringsId ? [dto.mentoringsId] : []),
            ];
      if (mentorIds.length > 0) {
        await this.coursesService.syncMentorings(mentorIds, course.id);
      }
      flashToast(
        req,
        'Program Created',
        'The new program has been added to this category.',
      );
      res.redirect(`/category/${categoryId}`);
    } catch (error: unknown) {
      const resp =
        error && typeof error === 'object' && 'getResponse' in error
          ? (
              error as { getResponse: () => { message?: string | string[] } }
            ).getResponse()
          : undefined;
      const messages = resp?.message;
      const errorMessage = Array.isArray(messages)
        ? messages.join(', ')
        : error instanceof Error
          ? error.message
          : 'program failed created';
      req.flash('error', errorMessage);
      res.redirect(`/category/${categoryId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Post('addStudent/:courseId')
  async addUserToCourse(
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
    @Body('userId') userId: string,
  ) {
    try {
      await this.coursesService.addUserToCourse(userId, courseId);
      flashToast(req, 'User Added', 'User successfully added to program');
      res.redirect(`/program/addUser/${courseId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to Add User',
        error instanceof Error ? error.message : 'User failed add to program',
      );
      res.redirect(`/program/addUser/${courseId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Get()
  async findAll(@Res() res: Response, @Req() req: Request) {
    const paymentSettings = await this.paymentSettingsService.effective();
    const mentorings =
      req.user!.role === 'super_admin'
        ? await this.coursesService.findMentoring()
        : [];
    const categories = await this.coursesService.findCategory();
    res.render('admin/course/index', {
      user: req.user,
      paymentSettings,
      mentorings,
      categories,
      isSuperAdmin: req.user!.role === 'super_admin',
    });
  }

  @Roles('admin', 'super_admin')
  @Get('filter')
  async filterKelas(
    @Res() res: Response,
    @Req() req: Request,
    @Query('search') search?: string,
    @Query('alphabet') alphabet?: string,
    @Query('status') status?: string,
    @Query('process') process?: string,
    @Query('mentor') mentor?: string,
    @Query('category') category?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const currentPage = Math.max(1, parseInt(page || '1', 10) || 1);
    const itemsPerPage = Math.min(100, Math.max(1, parseInt(limit || '5', 10) || 5));

    const result = await this.coursesService.findPaginatedCourses({
      search: search || undefined,
      alphabet: alphabet || undefined,
      status: status || undefined,
      process: process || undefined,
      mentor:
        req.user!.role === 'super_admin' ? mentor || undefined : undefined,
      category: category || undefined,
      page: currentPage,
      limit: itemsPerPage,
      userId: req.user!.role === 'admin' ? req.user!.id : undefined,
    });

    return res.json({
      data: result.data,
      totalItems: result.total,
      totalPages: Math.ceil(result.total / itemsPerPage),
      currentPage,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/create')
  async formCreate(@Res() res: Response, @Req() req: Request) {
    const category = await this.coursesService.findCategory();
    const courseType = await this.coursesService.findCourseTypes();
    const technologies = await this.coursesService.findTechnologies();
    const mentorings = await this.coursesService.findMentoring();

    return res.render('admin/course/create', {
      user: req.user,
      category,
      courseType,
      technologies,
      mentorings,
    });
  }

  @Roles('super_admin')
  @Get('/formCreate/:categoryId')
  async formCreateKelas(
    @Res() res: Response,
    @Req() req: Request,
    @Param('categoryId', new ParseUUIDPipe({ optional: true }))
    categoryId: string,
  ) {
    const category = await this.coursesService.findCategory();
    const courseType = await this.coursesService.findCourseTypes();
    const technologies = await this.coursesService.findTechnologies();
    const mentorings = await this.coursesService.findMentoring();

    return res.render('admin/course/formCreate', {
      user: req.user,
      courseType,
      technologies,
      mentorings,
      category,
      categoryId,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/create-syllabus/:courseId')
  async formCreateSyllabus(
    @Res() res: Response,
    @Req() req: Request,
    @Param('courseId') courseId: string,
  ) {
    const course = await this.coursesService.findOne(courseId);
    return res.render('admin/course/create_syllabus', {
      user: req.user,
      course,
      courseId,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/create-final-assignment/:courseId')
  async formCreateFinalAssignment(
    @Res() res: Response,
    @Req() req: Request,
    @Param('courseId') courseId: string,
  ) {
    const course = await this.coursesService.findOne(courseId);
    if (!capabilitiesForCourse(course).finalAssignment) {
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
    const existing = await this.finalAssignmentService.findByCourse(courseId);
    if (existing) {
      return res.redirect(`/program/edit-final-assignment/${courseId}`);
    }
    return res.render('admin/course/create_final_assignment', {
      user: req.user,
      course,
      courseId,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/portfolio-guide/:courseId')
  async portfolioGuideForm(
    @Param('courseId') courseId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const course = await this.coursesService.findOne(courseId);
    const guide = await this.portfoliosService.getPortfolioGuide(courseId);
    return res.render('admin/course/portfolio_guide', {
      user: req.user,
      course,
      guide,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/portfolio-guide/detail/:courseId')
  async portfolioGuideDetail(
    @Param('courseId') courseId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const course = await this.coursesService.findOne(courseId);
    if (!course) {
      req.flash('error', 'Program not found');
      return res.redirect('/program');
    }
    const guide = await this.portfoliosService.getPortfolioGuide(courseId);
    if (!guide) {
      return res.redirect(`/program/portfolio-guide/${courseId}`);
    }
    const portfolioGuideLocked =
      await this.portfoliosService.hasPortfolioForCourse(courseId);
    return res.render('admin/course/detail_portfolio_guide', {
      user: req.user,
      course,
      guide,
      portfolioGuideLocked,
    });
  }

  @Roles('admin', 'super_admin')
  @Post('/portfolio-guide/:courseId')
  async savePortfolioGuide(
    @Param('courseId') courseId: string,
    @Body('content') content: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      await this.coursesService.updatePortfolioGuide(courseId, content);
      flashToast(
        req,
        'Portfolio Guide Saved',
        'Portfolio instructions updated successfully.',
      );
      return res.redirect(`/program/portfolio-guide/detail/${courseId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        error instanceof Error
          ? error.message
          : 'Failed to save portfolio guide',
      );
      return res.redirect(`/program/portfolio-guide/${courseId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Delete('/portfolio-guide/:courseId')
  async deletePortfolioGuide(
    @Param('courseId') courseId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      if (await this.portfoliosService.hasPortfolioForCourse(courseId)) {
        flashToastError(
          req,
          'Cannot Delete Portfolio Guide',
          'Portfolio guide cannot be deleted because participants have already uploaded their portfolios.',
        );
        return res.redirect(`/program/portfolio-guide/detail/${courseId}`);
      }
      await this.portfoliosService.deletePortfolioGuide(courseId);
      flashToast(
        req,
        'Portfolio Guide Deleted',
        'Portfolio instructions removed successfully.',
      );
    } catch (error: unknown) {
      req.flash(
        'error',
        error instanceof Error
          ? error.message
          : 'Failed to delete portfolio guide',
      );
    }
    return res.redirect(`/program/detail/program/admin/${courseId}`);
  }

  @Roles('admin', 'super_admin')
  @Post('/create-final-assignment/:courseId')
  async createFinalAssignment(
    @Res() res: Response,
    @Req() req: Request,
    @Param('courseId') courseId: string,
  ) {
    const course = await this.coursesService.findOne(courseId);
    if (!capabilitiesForCourse(course).finalAssignment) {
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
    try {
      const formBody = req.body as {
        title?: string;
        description?: string;
        content?: string;
      };
      await this.finalAssignmentService.createOrUpdate(courseId, {
        title: String(formBody?.title ?? ''),
        description: String(formBody?.description ?? ''),
        content: String(formBody?.content ?? ''),
      });
      flashToast(
        req,
        'Final Assignment Created',
        'The new final assignment has been added to the program.',
      );
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        error instanceof Error
          ? error.message
          : 'Failed to create final assignment',
      );
      return res.redirect(`/program/create-final-assignment/${courseId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Get('/edit-final-assignment/:courseId')
  async formEditFinalAssignment(
    @Res() res: Response,
    @Req() req: Request,
    @Param('courseId') courseId: string,
  ) {
    const course = await this.coursesService.findOne(courseId);
    if (!capabilitiesForCourse(course).finalAssignment) {
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
    const finalAssignment =
      await this.finalAssignmentService.findByCourse(courseId);
    if (finalAssignment?.id) {
      const hasApproved =
        await this.finalAssignmentService.hasApprovedSubmission(
          finalAssignment.id,
        );
      if (hasApproved) {
        flashToastError(
          req,
          'Cannot Edit Final Assignment',
          'Final assignment cannot be edited because a user has already completed it.',
        );
        return res.redirect(`/program/detail/program/admin/${courseId}`);
      }
    }
    return res.render('admin/course/edit_final_assignment', {
      user: req.user,
      course,
      courseId,
      finalAssignment,
    });
  }

  @Roles('admin', 'super_admin')
  @Post('/edit-final-assignment/:courseId')
  async updateFinalAssignment(
    @Res() res: Response,
    @Req() req: Request,
    @Param('courseId') courseId: string,
  ) {
    const course = await this.coursesService.findOne(courseId);
    if (!capabilitiesForCourse(course).finalAssignment) {
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
    try {
      const formBody = req.body as {
        title?: string;
        description?: string;
        content?: string;
      };
      await this.finalAssignmentService.createOrUpdate(courseId, {
        title: String(formBody?.title ?? ''),
        description: String(formBody?.description ?? ''),
        content: String(formBody?.content ?? ''),
      });
      flashToast(
        req,
        'Final Assignment Updated',
        'Final assignment has been updated successfully.',
      );
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Update Failed',
        error instanceof Error
          ? error.message
          : 'Failed to update final assignment',
      );
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Get('/detail-final-assignment/:courseId')
  async detailFinalAssignment(
    @Res() res: Response,
    @Req() req: Request,
    @Param('courseId') courseId: string,
  ) {
    const course = await this.coursesService
      .findOne(courseId)
      .catch(() => null);
    if (!capabilitiesForCourse(course).finalAssignment) {
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
    const finalAssignment = await this.finalAssignmentService.findByCourse(
      courseId,
      true,
    );
    const submissions = finalAssignment?.id
      ? await this.finalAssignmentService.getSubmissions(finalAssignment.id)
      : [];
    return res.render('admin/course/detail_final_assignment', {
      user: req.user,
      course,
      courseId: course?.id || courseId,
      finalAssignment,
      submissions,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/edit-syllabus/:id')
  formEditSyllabus(
    @Res() res: Response,
    @Req() req: Request,
    @Param('id') id: string,
  ) {
    return res.redirect(`/syllabus/formEdit/${id}`);
  }

  @Roles('admin', 'super_admin')
  @Get('/detail-syllabus/:courseId')
  async detailSyllabus(
    @Res() res: Response,
    @Req() req: Request,
    @Param('courseId') courseId: string,
  ) {
    const course = await this.coursesService.findOne(courseId);
    return res.render('admin/course/detail_syllabus_item', {
      user: req.user,
      course,
      courseId,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/create-quiz-syllabus/:id')
  formCreateQuizSyllabus(
    @Res() res: Response,
    @Req() req: Request,
    @Param('id') id: string,
  ) {
    return res.redirect(`/syllabus/quiz/create/${id}`);
  }

  @Roles('admin', 'super_admin')
  @Get('/detail-quiz-syllabus/:id')
  detailQuizSyllabus(@Res() res: Response, @Param('id') id: string) {
    return res.redirect(`/syllabus/quiz/detail/${id}`);
  }

  @Roles('admin', 'super_admin')
  @Get('/edit-quiz-syllabus/:id')
  formEditQuizSyllabus(@Res() res: Response, @Param('id') id: string) {
    return res.redirect(`/quiz/formEdit/${id}`);
  }

  @Roles('admin', 'super_admin')
  @Get('/create-question-syllabus/:id')
  formCreateQuestionSyllabus(@Res() res: Response, @Param('id') id: string) {
    return res.redirect(`/question/formCreate/${id}`);
  }

  @Roles('admin', 'super_admin')
  @Get('/edit-question-syllabus/:id')
  formEditQuestionSyllabus(@Res() res: Response, @Param('id') id: string) {
    return res.redirect(`/question/FormEdit/${id}`);
  }

  @Roles('admin', 'super_admin')
  @Get('/addUser/:courseId')
  async formAddUser(
    @Res() res: Response,
    @Req() req: Request,
    @Param('courseId') courseId: string,
  ) {
    const users = await this.coursesService.findUser();
    const student = await this.coursesService.findStudent(courseId);
    const course = await this.coursesService.findOne(courseId);
    return res.render('admin/course/addUser', {
      user: req.user,
      course,
      users,
      student,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/edit/:courseId{/:categoryId}')
  async formEdit(
    @Res() res: Response,
    @Param('courseId') courseId: string,
    @Param('categoryId', new ParseUUIDPipe({ optional: true }))
    categoryId: string,
    @Req() req: Request,
  ) {
    const course = await this.coursesService.findOne(courseId);
    if (!course) {
      req.flash('error', 'Program not found');
      return res.redirect('/program');
    }

    const category = await this.coursesService.findCategory();
    const courseType = await this.coursesService.findCourseTypes();
    const technologies = await this.coursesService.findTechnologies();
    const mentorings = await this.coursesService.findMentoring();

    const structureLock =
      await this.coursesService.checkLearningStructureLock(courseId);

    return res.render('admin/course/edit', {
      learningStructureLocked: structureLock.isLocked,
      learningStructureLockHint: structureLock.hint || structureLock.reason,
      user: req.user,
      course,
      category,
      courseType,
      technologies,
      mentorings,
      categoryId,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/logbookMentor/:courseId')
  async getMentorLogbook(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const logbookMentor = await this.coursesService.findMentorLogbook(courseId);
    res.json(logbookMentor);
  }

  @Roles('admin', 'super_admin')
  @Get('/logbookUser/:courseId')
  async getLogbookUser(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const logbookUser = await this.coursesService.findLogBookUser(courseId);
    res.json(logbookUser);
  }

  @Roles('admin', 'super_admin')
  @Get('/mentorProgram/:courseId')
  async getMentorKelas(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const mentor = await this.coursesService.findCourseMentors(courseId);
    res.json(mentor);
  }

  @Roles('admin', 'super_admin')
  @Get('/week/:courseId')
  async getMinggu(@Param('courseId') courseId: string, @Res() res: Response) {
    const weeks = await this.coursesService.findCourseWeeks(courseId);
    res.json(weeks);
  }

  @Roles('super_admin', 'admin')
  @Get('/userProgram/:courseId')
  async getUserKelas(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const userCourses = await this.coursesService.findCourseUsers(courseId);
    res.json(userCourses);
  }

  @Roles('admin', 'super_admin')
  @Get('/installment/:courseId')
  async getCicilan(@Param('courseId') courseId: string, @Res() res: Response) {
    const availableMonths = await this.coursesService.findNo(courseId);
    const installments =
      await this.coursesService.findCourseInstallments(courseId);
    res.json({ availableMonths, installments });
  }

  @Roles('admin', 'super_admin')
  @Get('/register/:courseId')
  async getRegistration(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const registration =
      await this.coursesService.findCourseRegistrations(courseId);
    res.json(registration);
  }

  @Roles('admin', 'super_admin')
  @Get('/paymentInstallment/:courseId')
  async getPaymentInstallment(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const paymentInstallment =
      await this.coursesService.findCoursePaymentInstallments(courseId);
    res.json(paymentInstallment);
  }

  @Roles('admin', 'super_admin')
  @Get('/benefit/:courseId')
  async getProgramBenefit(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const course_benefits =
      await this.coursesService.findProgramBenefit(courseId);
    res.json(course_benefits);
  }

  @Roles('admin', 'super_admin')
  @Get('/participants/:courseId')
  async getProgramParticipants(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const participants =
      await this.coursesService.findCourseParticipants(courseId);
    res.json(participants);
  }

  @Roles('admin', 'super_admin')
  @Get('/faq/:courseId')
  async getCourseQuestions(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const courseQuestions =
      await this.coursesService.findCourseQuestions(courseId);
    res.json(courseQuestions);
  }

  @Roles('admin', 'super_admin')
  @Get('/flow/:courseId')
  async getCourseFlow(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const course_flows = await this.coursesService.findCourseFlows(courseId);
    res.json(course_flows);
  }

  @Roles('admin', 'super_admin')
  @Get('/payment/:courseId')
  async getPembayaran(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const payment = await this.coursesService.findCoursePayments(courseId);
    res.json(payment);
  }

  @Roles('admin', 'super_admin')
  @Get('/alumni/:courseId')
  async getAlumni(@Param('courseId') courseId: string, @Res() res: Response) {
    const alumni = await this.coursesService.findCourseAlumni(courseId);
    res.json(alumni);
  }

  @Roles('admin', 'super_admin')
  @Get('/portfolio/:courseId')
  async getPortfolio(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const portfolios = await this.coursesService.findCoursePortfolios(courseId);
    res.json(portfolios);
  }

  @Roles('admin', 'super_admin')
  @Get('/detail/program/admin/:courseId')
  async detailKelas(
    @Param('courseId') courseId: string,
    @Query('categoryId') categoryId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    if (req.user!.role === 'admin') {
      const course = await this.coursesService.findOneAdminCourse(courseId);
      if (!course) {
        req.flash('error', 'Program not found');
        return res.redirect('/program');
      }
      const lastWeek = await this.coursesService.findLastWeek(courseId);
      const caps = capabilitiesForCourse(course);
      const portfolioGuide =
        await this.portfoliosService.getPortfolioGuide(courseId);
      const portfolioGuideLocked =
        !!portfolioGuide &&
        (await this.portfoliosService.hasPortfolioForCourse(courseId));
      if (
        course.programType === 'non_bootcamp' ||
        caps.structure === 'syllabus'
      ) {
        return res.render('admin/course/detail_syllabus', {
          user: req.user,
          course,
          lastWeek,
          categoryId,
          caps,
          portfolioGuide,
          portfolioGuideLocked,
        });
      }
      return res.render('admin/course/detail', {
        user: req.user,
        course,
        lastWeek,
        categoryId,
        caps,
        portfolioGuide,
        portfolioGuideLocked,
      });
    } else if (req.user!.role === 'super_admin') {
      const course = await this.coursesService.findOne(courseId);
      const lastWeek = await this.coursesService.findLastWeek(courseId);
      const caps = capabilitiesForCourse(course);
      const portfolioGuide =
        await this.portfoliosService.getPortfolioGuide(courseId);
      const portfolioGuideLocked =
        !!portfolioGuide &&
        (await this.portfoliosService.hasPortfolioForCourse(courseId));
      res.render('super_admin/course/detail', {
        user: req.user,
        course,
        categoryId,
        lastWeek,
        caps,
        portfolioGuide,
        portfolioGuideLocked,
      });
    }
  }

  @Roles('user')
  @Get('myProgram/:id')
  async myCourse(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
    @Req() req: Request,
    @Query('courseId') courseId?: string,
  ) {
    const course = await this.coursesService.findMyCourse(id);
    const category = await this.coursesService.findCategoryMyProgram(id);
    const courseType = await this.coursesService.findMyProgramCourseTypes(id);
    const userWithCourses = { userCourses: course.map((c) => ({ course: c })) };

    const selectedCourseId = courseId ? String(courseId) : course[0]?.id;
    const activeCourse =
      course.find((c) => c.id === selectedCourseId) ?? course[0];
    const profileUser = await this.usersService.findOne(id);
    const logbooks = await this.usersService.findAllLogbooks(id);
    const portfolio = await this.usersService.findPortfolio(id);
    const portfolioCourseIds = portfolio
      .map((item) => item.course?.id)
      .filter((courseId): courseId is string => Boolean(courseId));
    const certificateCourseIds =
      await this.usersService.findCertificateCourseIds(id);

    // Rute ini merender shell yang sama dengan GET /users/profile, termasuk tab
    // Dashboard-nya. Tanpa data ini, menekan Dashboard di sidebar dari halaman
    // myProgram menampilkan angka nol di semua kartu statistik.
    const { dashboardStats, ongoingCourses, programComposition } =
      await this.usersService.getDashboardData(req.user!.id);

    // Kapabilitas tipe program. Template tidak pernah menyebut nama tipenya,
    // ia membaca caps - lihat courses/program-type.ts.
    const caps = capabilitiesForCourse(activeCourse);

    // Panel mana yang aktif pada gambar PERTAMA. Template memakai ini untuk
    // memasang style="display:none" pada panel yang tidak aktif, supaya sebelum
    // Alpine berjalan halaman tidak menampilkan SEMUA panel bertumpuk lalu
    // menyembunyikannya - itulah yang terlihat sebagai halaman melompat.
    let initialSection =
      String(String(typeof req.query.tab === 'string' ? req.query.tab : '')) ||
      (courseId ? 'uiux' : 'learning');
    if (
      initialSection === 'assignment' &&
      !caps.finalAssignment &&
      caps.structure !== 'weeks'
    ) {
      initialSection = 'uiux';
    }
    // Apakah program ini sudah tuntas.
    //
    // `userWithCourses` di atas bukan baris pendaftaran sungguhan - ia dirakit
    // dari daftar course (`course.map((c) => ({ course: c }))`), jadi kolom
    // `progress` memang tidak pernah ada di dalamnya. Itu sebabnya panel
    // Certificate sempat menyatakan program yang sudah selesai sebagai belum
    // selesai. Di sini dibaca dari baris user_courses yang sebenarnya.
    // Hitungan untuk ringkasan tab My Logbook di dalam shell.
    const stats = activeCourse
      ? await this.coursesService.findLearningStats(activeCourse.id, id)
      : null;
    const enrolments = await this.usersService.findWithCourses(id);
    const activeCourseCompleted = !!enrolments?.userCourses?.find(
      (uc) => uc.course?.id === activeCourse?.id && uc.progress,
    );

    const isNonBootcamp =
      activeCourse?.programType === 'non_bootcamp' ||
      (activeCourse?.programType as string) === 'non_bootcamp';
    const isProgramNotStarted = isNonBootcamp
      ? activeCourse?.status === 'unlaunch'
      : activeCourse?.status === 'launch' || activeCourse?.status === 'unlaunch';

    res.render('user/user_profile/index', {
      course,
      activeCourse,
      user: req.user,
      category,
      courseType,
      userWithCourses,
      logbooks,
      portfolio,
      portfolioCourseIds,
      certificateCourseIds,
      hasBiodata: Boolean(profileUser.biodata?.fullName?.trim()),
      certificateTemplates: Object.fromEntries(
        course.map((item) => [item.id, certificateTemplateForCourse(item)]),
      ),
      activeSection: courseId ? 'uiux' : 'learning',
      initialSection,
      stats,
      activeCourseCompleted,
      caps,
      isProgramNotStarted,
      // Peta untuk sisi klien: berpindah program tidak memuat ulang halaman,
      // jadi sakelar logbook harus ikut berpindah.
      programCaps: Object.fromEntries(
        course.map((c) => [c.id, capabilitiesForCourse(c)]),
      ),
      dashboardStats,
      ongoingCourses,
      programComposition,
      bareShell: true,
    });
  }

  @Roles('user')
  @Get('myProgram/:id/fragment')
  async myCourseFragment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
    @Req() req: Request,
    @Query('courseId') courseId?: string,
  ) {
    const course = await this.coursesService.findMyCourse(id);
    const selectedCourseId = courseId ? String(courseId) : course[0]?.id;
    const activeCourse =
      course.find((c) => c.id === selectedCourseId) ?? course[0];

    if (!activeCourse) {
      return res.send('');
    }

    const isNonBootcamp =
      activeCourse.programType === 'non_bootcamp' ||
      (activeCourse.programType as string) === 'non_bootcamp';

    // Program bootcamp tetap menunggu pembelajaran dibuka (hanya saat 'learning' atau 'done').
    // Program non-bootcamp: isProgramNotStarted tidak dipakai di template non_bootcamp.hbs,
    // silabus selalu langsung ditampilkan tanpa cek status.
    const isProgramNotStarted = isNonBootcamp
      ? activeCourse.status === 'unlaunch'
      : activeCourse.status === 'launch' || activeCourse.status === 'unlaunch';
    const lang = res.locals?.lang || req.cookies?.lang || 'id';

    if (isNonBootcamp) {
      const syllabuses = await this.coursesService.findSyllabusForUser(
        activeCourse.id,
        id,
      );

      return res.render(
        'partials/user/sidebar_user_profile/my_learning/start_learning/non_bootcamp',
        {
          course: activeCourse,
          syllabuses,
          user: req.user,
          caps: capabilitiesForCourse(activeCourse),
          isProgramNotStarted,
          isNonBootcamp: true,
          lang,
          layout: false,
        },
      );
    }

    // Panel ini kini merender komposisi program_detail yang dipindahkan dari
    // halaman landing, jadi datanya harus sama persis dengan yang dulu disiapkan
    // untuk kelas/detail.hbs: status buka-kunci per minggu dari findWeeks(),
    // baris user_courses, dan portfolio student pada course ini.
    const [minggu, user_kelas, portfolio] = await Promise.all([
      activeCourse
        ? this.coursesService.findWeeks(activeCourse.id, id)
        : Promise.resolve([]),
      activeCourse
        ? this.coursesService.getUserCourseRelation(id, activeCourse.id)
        : Promise.resolve(null),
      activeCourse
        ? this.coursesService.findOnePortfolio(id, activeCourse.id)
        : Promise.resolve(null),
    ]);

    // Ringkasan kemajuan untuk kepala panel. Dihitung di sini, bukan di
    // template: Handlebars tidak punya penjumlahan bersyarat, dan status
    // minggu sudah ada di `minggu` sehingga tidak perlu query tambahan.
    // Sumber kebenarannya sama dengan yang dipakai button_week.hbs:
    //   terbuka  = weekProgresses[0].process
    //   selesai  = weekProgresses[0].quiz
    const weekState = (w: (typeof minggu)[number]) => {
      const p = w.weekProgresses?.[0];
      return { unlocked: p?.process === true, done: p?.quiz === true };
    };
    const totalWeeks = minggu.length;
    const completedWeeks = minggu.filter((w) => weekState(w).done).length;
    // Minggu berjalan = minggu terbuka pertama yang belum selesai. Kalau
    // semuanya sudah selesai, tidak ada minggu berjalan.
    const currentWeek =
      minggu.find((w) => {
        const st = weekState(w);
        return st.unlocked && !st.done;
      }) ?? null;
    const progress = {
      totalWeeks,
      completedWeeks,
      percent: totalWeeks ? Math.round((completedWeeks / totalWeeks) * 100) : 0,
      currentWeekId: currentWeek?.id ?? null,
      currentWeekNumber: currentWeek?.weekNumber ?? null,
      allDone: totalWeeks > 0 && completedWeeks === totalWeeks,
    };

    return res.render(
      'partials/user/sidebar_user_profile/my_learning/start_learning/index',
      {
        course: activeCourse,
        minggu,
        progress,
        user_kelas,
        portfolio,
        user: req.user,
        caps: capabilitiesForCourse(activeCourse),
        isProgramNotStarted,
        isNonBootcamp: false,
        lang,
        layout: false,
      },
    );
  }

  @Roles('user')
  @Get('myProgram/:id/fragment/portfolio-guide')
  async myCoursePortfolioGuideFragment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
    @Query('courseId') courseId?: string,
  ) {
    const course = await this.coursesService.findMyCourse(id);
    const selectedCourseId = courseId ? String(courseId) : course[0]?.id;
    const activeCourse =
      course.find((c) => c.id === selectedCourseId) ?? course[0];

    // Panduan portfolio milik program ini. Terbuka hanya setelah student lulus
    // seluruh syarat pembelajaran (syllabus/week terakhir lewat
    // hasCompletedLearning); sebelum itu kartu tampil terkunci.
    const guide = activeCourse?.id
      ? await this.portfoliosService.getPortfolioGuide(activeCourse.id)
      : null;
    const unlocked = activeCourse?.id
      ? await this.portfoliosService.hasCompletedLearning(id, activeCourse.id)
      : false;

    return res.render(
      'partials/user/sidebar_user_profile/my_learning/start_learning/portfolio_guide/index',
      {
        course: activeCourse,
        guide,
        unlocked,
        caps: capabilitiesForCourse(activeCourse),
        layout: false,
      },
    );
  }

  @Roles('user')
  @Get('myProgram/:id/fragment/detail-program')
  async myCourseDetailProgramFragment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
    @Query('courseId') courseId?: string,
  ) {
    const course = await this.coursesService.findMyCourse(id);
    const selectedCourseId = courseId ? String(courseId) : course[0]?.id;
    const activeCourse =
      course.find((c) => c.id === selectedCourseId) ?? course[0];

    // Informasi program untuk tab Detail Program. Teknologi, mentor, dan alur
    // belajar dimuat hanya jika course aktif tersedia supaya tab tetap aman
    // ketika student belum punya program.
    const technologies = activeCourse?.id
      ? await this.coursesService.findCourseTechnologies(activeCourse.id)
      : [];
    const mentors = activeCourse?.id
      ? await this.coursesService.findCourseMentors(activeCourse.id)
      : [];
    const course_flows = activeCourse?.id
      ? await this.coursesService.findCourseFlows(activeCourse.id)
      : [];

    return res.render(
      'partials/user/sidebar_user_profile/my_learning/start_learning/detail_program/index',
      {
        course: activeCourse,
        technologies,
        mentors,
        course_flows,
        caps: capabilitiesForCourse(activeCourse),
        layout: false,
      },
    );
  }

  @Roles('user')
  @Get('myProgram/:id/fragment/assignment')
  async myCourseAssignmentFragment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
    @Query('courseId') courseId?: string,
  ) {
    const course = await this.coursesService.findMyCourse(id);
    const selectedCourseId = courseId ? String(courseId) : course[0]?.id;
    const activeCourse =
      course.find((c) => c.id === selectedCourseId) ?? course[0];
    const caps = capabilitiesForCourse(activeCourse);

    // Tab Tugas Akhir untuk program yang punya tugas akhir menampilkan SATU
    // tugas milik program itu, bukan daftar tugas per minggu - dan bukan
    // karena program ini tidak punya minggu, tapi karena tugas akhir adalah
    // satuan penilaiannya sendiri. Lihat courses/program-type.ts.
    //
    // Program tanpa tugas akhir (LPK) tetap memakai akordeon per minggu, dan
    // tugas mingguan di sana bisa dikumpulkan lewat sesi - jadi tidak ada
    // jalur yang hilang saat tab ini diganti.
    if (caps.finalAssignment) {
      const finalAssignment = activeCourse?.id
        ? await this.finalAssignmentService.findByCourse(activeCourse.id)
        : null;
      const finalAssignmentSubmission =
        finalAssignment?.id && id
          ? await this.finalAssignmentService.findSubmissionByUser(
              finalAssignment.id,
              id,
            )
          : null;
      const isLocked =
        activeCourse?.id && id
          ? await this.finalAssignmentService.isLocked(activeCourse.id, id)
          : false;

      return res.render('partials/user/sidebar_user_profile/assignment/index', {
        course: activeCourse,
        stats: null,
        weekSummaries: null,
        caps,
        finalAssignment,
        finalAssignmentSubmission,
        isLocked,
        layout: false,
      });
    }

    if (caps.structure !== 'weeks') {
      return res.render('partials/user/sidebar_user_profile/assignment/index', {
        course: activeCourse,
        stats: null,
        weekSummaries: null,
        caps,
        finalAssignment: null,
        finalAssignmentSubmission: null,
        layout: false,
      });
    }

    // Hitungan untuk kepala tab (lihat CoursesService.findLearningStats).
    const stats = await this.coursesService.findLearningStats(
      activeCourse?.id,
      id,
    );

    // Hitungan per minggu untuk kepala akordeon, supaya student tahu isi
    // sebuah minggu tanpa harus membukanya dulu.
    const weekSummaries = await this.coursesService.findWeekSummaries(
      activeCourse?.id,
      id,
    );

    return res.render('partials/user/sidebar_user_profile/assignment/index', {
      course: activeCourse,
      stats,
      weekSummaries,
      caps,
      finalAssignment: null,
      finalAssignmentSubmission: null,
      layout: false,
    });
  }

  @Roles('user')
  @Get('myProgram/:id/fragment/presentation')
  async myCoursePresentationFragment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
    @Req() req: Request,
    @Query('courseId') courseId?: string,
  ) {
    const course = await this.coursesService.findMyCourse(id);
    const selectedCourseId = courseId ? String(courseId) : course[0]?.id;
    const activeCourse =
      course.find((c) => c.id === selectedCourseId) ?? course[0];

    // Hitungan untuk kepala tab (lihat CoursesService.findLearningStats).
    const stats = await this.coursesService.findLearningStats(
      activeCourse?.id,
      id,
    );

    // Hitungan per minggu untuk kepala akordeon, supaya student tahu isi
    // sebuah minggu tanpa harus membukanya dulu.
    const weekSummaries = await this.coursesService.findWeekSummaries(
      activeCourse?.id,
      id,
    );

    return res.render(
      'partials/user/sidebar_user_profile/my_learning/start_learning/attendance/index',
      {
        course: activeCourse,
        user: req.user,
        stats,
        weekSummaries,
        caps: capabilitiesForCourse(activeCourse),
        layout: false,
      },
    );
  }

  @Roles('user')
  @Get('myProgram/:id/fragment/quiz')
  async myCourseQuizFragment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
    @Query('courseId') courseId?: string,
  ) {
    const course = await this.coursesService.findMyCourse(id);
    const selectedCourseId = courseId ? String(courseId) : course[0]?.id;
    const activeCourse =
      course.find((c) => c.id === selectedCourseId) ?? course[0];

    // Hitungan untuk kepala tab (lihat CoursesService.findLearningStats).
    const stats = await this.coursesService.findLearningStats(
      activeCourse?.id,
      id,
    );

    // Hitungan per minggu untuk kepala akordeon, supaya student tahu isi
    // sebuah minggu tanpa harus membukanya dulu.
    const weekSummaries = await this.coursesService.findWeekSummaries(
      activeCourse?.id,
      id,
    );

    return res.render(
      'partials/user/sidebar_user_profile/my_learning/start_learning/quiz/index',
      {
        course: activeCourse,
        stats,
        weekSummaries,
        caps: capabilitiesForCourse(activeCourse),
        layout: false,
      },
    );
  }

  @Roles('user')
  @Get('program/detail/:courseId')
  async viewDetail(
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        courseId,
      )
    ) {
      throw new NotFoundException('Course not found');
    }
    const course = await this.coursesService.findOneCourse(courseId);
    const check_user = await this.coursesService.checkUserInCourse(
      course.id,
      req.user!.id,
    );
    const kelass = await this.coursesService.allClassExcept(course.id);
    const courseQuestions =
      await this.coursesService.findCourseQuestions(courseId);
    const faqs = courseQuestions.map((cq) => ({
      question: cq.questions,
      answer: cq.answers,
    }));
    const course_benefits =
      await this.coursesService.findProgramBenefit(courseId);
    course.programBenefits = course_benefits;
    const technologies =
      await this.coursesService.findCourseTechnologies(courseId);
    const installments =
      await this.coursesService.findCourseInstallments(courseId);
    const studentList = await this.coursesService.sumStudent(course.id);
    const mentors = await this.coursesService.findCourseMentors(course.id);

    const statusOptions = [
      'University Student',
      'Fresh Graduate',
      'Job Seeker',
      'Employee',
      'Freelancer',
      'Entrepreneur',
      'Other',
    ];
    const referalSourceOptions = REFERAL_SOURCES;

    const caps = capabilitiesForCourse(course);

    if (course.checkPaid === false) {
      // 1. DI SINI JALURNYA SUDAH DIUBAH KE FOLDER BARU
      const course_flows = await this.coursesService.findCourseFlows(course.id);
      res.render('detail_program/free_program/index', {
        course,
        caps,
        course_flows,
        user: req.user,
        kelass,
        check_user,
        studentList,
        faqs,
        course_benefits,
        technologies,
        installments,
        mentors,
        currentStatusOptions: statusOptions,
        referalSourceOptions,
      });
    } else {
      const course_flows = await this.coursesService.findCourseFlows(course.id);
      res.render('detail_program/paid_program/index', {
        course,
        caps,
        category: course.category,
        user: req.user,
        kelass,
        check_user,
        studentList,
        courseQuestions,
        faqs,
        course_flows,
        course_benefits,
        technologies,
        installments,
        mentors,
      });
    }
  }
  @DenyRoles('super_admin', 'admin')
  @Get(':id')
  async detail(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      throw new NotFoundException('Course not found');
    }

    let isUserInKelas = false;
    if (!req.user) {
      const course = await this.coursesService.findOneUserCourse(id);
      const [
        courseQuestions,
        course_benefits,
        technologies,
        installments,
        studentList,
        mentors,
        course_flows,
      ] = await Promise.all([
        this.coursesService.findCourseQuestions(id),
        this.coursesService.findProgramBenefit(id),
        this.coursesService.findCourseTechnologies(id),
        this.coursesService.findCourseInstallments(id),
        this.coursesService.sumStudent(course.id),
        this.coursesService.findCourseMentors(course.id),
        this.coursesService.findCourseFlows(id),
      ]);

      const faqs = courseQuestions.map((cq) => ({
        question: cq.questions,
        answer: cq.answers,
      }));

      const statusOptions = [
        'University Student',
        'Fresh Graduate',
        'Job Seeker',
        'Employee',
        'Freelancer',
        'Entrepreneur',
        'Other',
      ];
      const referalSourceOptions = REFERAL_SOURCES;

      const caps = capabilitiesForCourse(course);

      if (course.checkPaid === false) {
        course.programBenefits = course_benefits;
        res.render('detail_program/free_program/index', {
          course,
          caps,
          course_flows,
          course_benefits,
          studentList,
          technologies,
          installments,
          mentors,
          faqs,
          currentStatusOptions: statusOptions,
          referalSourceOptions,
        });
      } else {
        res.render('detail_program/paid_program/index', {
          course,
          caps,
          userActivePayment: null,
          category: course.category,
          studentList,
          courseQuestions,
          faqs,
          course_flows,
          course_benefits,
          technologies,
          installments,
          mentors,
        });
      }
    } else {
      const course = await this.coursesService.findOneUserLaunchCourse(id);
      for (const u of course.userCourses) {
        if (u.user.id === req.user.id) {
          isUserInKelas = true;
          break;
        }
      }
      if (isUserInKelas) {
        // Student yang SUDAH terdaftar dibawa ke Start Learning di backoffice.
        // Sebelumnya di sini dirender kelas/detail.hbs, yang memakai navbar publik
        // dan footer, sehingga student mendapat chrome landing di tengah alur
        // belajarnya. Barisnya memang sudah pernah ditulis lalu dikomentari.
        // Pengunjung yang belum terdaftar tetap melihat halaman pemasaran di
        // cabang else.
        return res.redirect(
          `/program/myProgram/${req.user.id}?courseId=${course.id}`,
        );
      } else {
        const course = await this.coursesService.findOneUserCourse(id);
        const [
          courseQuestions,
          course_benefits,
          technologies,
          installments,
          studentList,
          mentors,
          course_flows,
          userActivePayment,
        ] = await Promise.all([
          this.coursesService.findCourseQuestions(id),
          this.coursesService.findProgramBenefit(id),
          this.coursesService.findCourseTechnologies(id),
          this.coursesService.findCourseInstallments(id),
          this.coursesService.sumStudent(course.id),
          this.coursesService.findCourseMentors(course.id),
          this.coursesService.findCourseFlows(id),
          req.user
            ? this.coursesService.findUserActivePayment(req.user.id, id)
            : Promise.resolve(null),
        ]);

        const faqs = courseQuestions.map((cq) => ({
          question: cq.questions,
          answer: cq.answers,
        }));
        course.programBenefits = course_benefits;

        const statusOptions = [
          'University Student',
          'Fresh Graduate',
          'Job Seeker',
          'Employee',
          'Freelancer',
          'Entrepreneur',
          'Other',
        ];
        const referalSourceOptions = REFERAL_SOURCES;

        const caps = capabilitiesForCourse(course);

        if (course.checkPaid === false) {
          res.render('detail_program/free_program/index', {
            user: req.user,
            course,
            caps,
            course_flows,
            course_benefits,
            studentList,
            technologies,
            installments,
            mentors,
            faqs,
            currentStatusOptions: statusOptions,
            referalSourceOptions,
          });
        } else {
          res.render('detail_program/paid_program/index', {
            userActivePayment,
            user: req.user,
            course,
            caps,
            category: course.category,
            studentList,
            courseQuestions,
            faqs,
            course_flows,
            course_benefits,
            technologies,
            installments,
            mentors,
          });
        }
      }
    }
  }

  @Get('api/detail/:id/benefit')
  async getBenefit(@Param('id') id: string, @Res() res: Response) {
    const course_benefits = await this.coursesService.findProgramBenefit(id);
    return res.json({ course_benefits });
  }

  @Get('api/detail/:id/faq')
  async getFaq(@Param('id') id: string, @Res() res: Response) {
    const courseQuestions = await this.coursesService.findCourseQuestions(id);
    return res.json({ courseQuestions });
  }

  @Get('api/detail/:id/flow')
  async getFlow(@Param('id') id: string, @Res() res: Response) {
    const course_flows = await this.coursesService.findCourseFlows(id);
    return res.json({ course_flows });
  }

  @Get('api/detail/:id/mentor')
  async getMentor(@Param('id') id: string, @Res() res: Response) {
    const mentor = await this.coursesService.findCourseMentors(id);
    return res.json({ mentor });
  }

  @Roles('admin', 'super_admin')
  @Patch(':courseId')
  @UseInterceptors(
    FileInterceptor('image', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    minWidth: 1900,
    maxWidth: 1920,
    minHeight: 1000,
    maxHeight: 1080,
    folder: 'program',
    maxSize: 10 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
  })
  async update(
    @UploadedFile() gambar: Express.Multer.File,
    @Param('courseId') courseId: string,
    @Body() body: any,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const course = await this.coursesService.findOne(courseId);
      const dto = mapUpdateProgram(
        (req.body ?? body) as Record<string, unknown>,
        req.user,
      );
      await this.createValidationPipe.transform(dto, {
        type: 'body',
        metatype: UpdateCoursesDto,
        data: '',
      });

      const targetMentorIds =
        dto.mentoringsIds !== undefined
          ? dto.mentoringsIds
          : dto.mentoringsId
            ? [dto.mentoringsId]
            : undefined;

      if (targetMentorIds !== undefined) {
        await this.coursesService.syncMentorings(targetMentorIds, course.id);
      }

      await this.coursesService.update(courseId, dto);

      // Hapus gambar lama SETELAH update DB berhasil agar tidak kehilangan
      // referensi jika update() melempar error.
      if (gambar) {
        await this.coursesService.deleteFile(course.image);
      }

      flashToast(
        req,
        'Changes Saved',
        'The program information has been updated.',
      );

      res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      const resp =
        error && typeof error === 'object' && 'getResponse' in error
          ? (
              error as { getResponse: () => { message?: string | string[] } }
            ).getResponse()
          : undefined;
      const messages = resp?.message;
      const errorMessage = Array.isArray(messages)
        ? messages.join(', ')
        : error instanceof Error
          ? error.message
          : 'failed update program';
      flashToastError(req, 'Gagal Mengedit Program', errorMessage);
      req.flash('error', errorMessage);
      res.redirect(`/program/detail/program/admin/${courseId}`);
    }
  }

  @Roles('super_admin')
  @Patch(':courseId/toggle-launch')
  async updateLaunch(
    @Param('courseId') courseId: string,
    @Body() updateCourseDto: UpdateCoursesDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.coursesService.updateLaunch(courseId, updateCourseDto);
      flashToast(
        req,
        'Program Updated',
        'The program launch status has been changed.',
      );
      res.redirect('/program');
    } catch (error: unknown) {
      req.flash(
        'error',
        error instanceof Error ? error.message : 'program failed to launch',
      );
      res.redirect('/program');
    }
  }

  @Roles('super_admin')
  @Patch(':courseId/toggle-launch-json')
  async updateLaunchJson(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    try {
      const result = await this.coursesService.toggleLaunch(courseId);
      return res.json({
        success: true,
        launch: result.launch,
        status: result.status,
      });
    } catch (error: unknown) {
      return res.status(500).json({
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to toggle launch',
      });
    }
  }

  @Roles('super_admin')
  @Patch(':courseId/status-json')
  async updateStatusJson(
    @Param('courseId') courseId: string,
    @Body('status') status: CourseStatus,
    @Res() res: Response,
  ) {
    try {
      const result = await this.coursesService.updateProgramStatus(
        courseId,
        status,
      );
      return res.json({
        success: true,
        status: result.status,
        launch: result.launch,
      });
    } catch (error: unknown) {
      return res.status(400).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Failed to update program status',
      });
    }
  }

  @Roles('super_admin')
  @Patch(':courseId/toggle-status')
  async updateStatus(
    @Param('courseId') courseId: string,
    @Body() updateCourseDto: UpdateCoursesDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.coursesService.updateLaunch(courseId, updateCourseDto);
      flashToast(
        req,
        'Program Updated',
        'The program status has been changed.',
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        error instanceof Error
          ? error.message
          : 'program failed to switch status',
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    }
  }
  @Roles('super_admin')
  @Delete(':courseId/json')
  async removeJson(@Param('courseId') courseId: string, @Res() res: Response) {
    try {
      const course = await this.coursesService.findOne(courseId);
      if (!course) {
        return res
          .status(404)
          .json({ success: false, message: 'Program not found' });
      }
      await this.coursesService.remove(courseId, false);
      await this.coursesService.deleteFile(course.image);
      return res.json({
        success: true,
        message: 'Program has been successfully deleted.',
      });
    } catch (error: unknown) {
      return res.status(400).json({
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to delete program',
      });
    }
  }

  @Roles('admin', 'super_admin')
  @Delete(':courseId')
  async remove(
    @Param('courseId') courseId: string,
    @Body('previous') previous: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const course = await this.coursesService.findOne(courseId);
      if (!course) {
        flashToastError(req, 'Program Not Found', 'Program not found');
        return res.redirect(previous || '/program');
      }
      await this.coursesService.remove(courseId);
      await this.coursesService.deleteFile(course.image);
      flashToast(
        req,
        'Program Deleted',
        'The program has been permanently removed.',
      );
      return res.redirect(previous || '/program');
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'Failed to remove program';
      flashToastError(req, 'Failed to Remove Program', msg);
      return res.redirect(
        previous || `/program/detail/program/admin/${courseId}`,
      );
    }
  }

  @Roles('admin', 'super_admin')
  @Post('removeStudents/:courseId')
  async removeStudentsFromCourse(
    @Param('courseId') courseId: string,
    @Body('userIds') rawUserIds: any,
    @Body('ids') rawIds: any,
    @Body('redirectUrl') redirectUrl: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const wantsJson =
      req.xhr ||
      (req.headers.accept &&
        req.headers.accept.includes('application/json') &&
        !req.headers.accept.includes('text/html'));

    let userIds: string[] = [];
    const source = rawUserIds ?? rawIds;
    if (Array.isArray(source)) {
      userIds = source.map(String).filter(Boolean);
    } else if (typeof source === 'string' && source.trim()) {
      try {
        const parsed = JSON.parse(source);
        if (Array.isArray(parsed)) userIds = parsed.map(String).filter(Boolean);
        else
          userIds = source
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
      } catch {
        userIds = source
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    try {
      const count = await this.coursesService.removeMultipleCourseUsers(
        userIds,
        courseId,
      );
      if (wantsJson) {
        return res.json({
          success: true,
          count,
          message: `Successfully removed ${count} student(s) from the program.`,
        });
      }
      flashToast(
        req,
        'Removed Successfully',
        `Successfully removed ${count} student(s) from the program.`,
      );
      return res.redirect(
        redirectUrl || req.header('Referer') || `/program/addUser/${courseId}`,
      );
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to remove students from program';
      if (wantsJson) {
        return res.status(400).json({
          success: false,
          message: msg,
        });
      }
      flashToastError(req, 'Failed to Remove', msg);
      return res.redirect(
        redirectUrl || req.header('Referer') || `/program/addUser/${courseId}`,
      );
    }
  }

  @Roles('admin', 'super_admin')
  @Delete('removeStudents/:courseId')
  async removeStudentsFromCourseDelete(
    @Param('courseId') courseId: string,
    @Body('userIds') rawUserIds: any,
    @Body('ids') rawIds: any,
    @Body('redirectUrl') redirectUrl: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.removeStudentsFromCourse(
      courseId,
      rawUserIds,
      rawIds,
      redirectUrl,
      req,
      res,
    );
  }

  @Roles('admin', 'super_admin')
  @Delete(':userId/program/:courseId')
  async removeCourseUser(
    @Param('userId') userId: string,
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.coursesService.removeCourseUser(userId, courseId);
      flashToast(
        req,
        'User Removed',
        'The user has been permanently removed from the program.',
      );
      res.redirect(`/program/addUser/${courseId}`);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to Remove Student',
        error instanceof Error
          ? error.message
          : 'Failed to remove user from program',
      );
      res.redirect(`/program/addUser/${courseId}`);
    }
  }

  // Halaman detail sesi.
  //
  // WAJIB dideklarasikan SEBELUM `session/:weeksId` di bawahnya: Nest mencocokkan
  // rute sesuai urutan pendaftaran, jadi kalau terbalik, `session/:weeksId` akan
  // menelan "detail" sebagai weeksId dan halaman ini tidak pernah tercapai.
  @Roles('user')
  @Get('session/detail/:sessionId')
  async sessionDetail(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const detail = await this.coursesService.findSessionDetail(
      sessionId,
      req.user!.id,
    );

    // Sesi terkunci tidak dirender isinya; student dikembalikan ke area belajar
    // dengan alasannya. Penguncian dihitung di service, bukan di template.
    if (!detail.unlocked) {
      req.flash(
        'error',
        'Complete the previous session before opening this one.',
      );
      return res.redirect(
        `/program/myProgram/${req.user!.id}?courseId=${detail.course.id}`,
      );
    }

    // Bentuk data dirapikan di sini, bukan di template: Handlebars tidak punya
    // filter, jadi mengelompokkan materi per jenis di view berarti tiga kali
    // perulangan penuh beserta {{#if}} di dalamnya.
    // Dikelompokkan per jenis, tetapi daftar isinya ikut dibawa: halaman
    // menyebut judul tiap materi, bukan hanya jumlahnya. Satu sesi bisa punya
    // beberapa PDF, dan "PDF Material 3" tidak memberi tahu apa pun tentang
    // ketiganya.
    const byType = (t: string) =>
      detail.session.materials.filter((m) => m.fileType === t);
    const materialGroups = [
      { type: 'pdf', icon: 'fa-file-pdf', items: byType('pdf') },
      { type: 'ppt', icon: 'fa-file-powerpoint', items: byType('ppt') },
      { type: 'video', icon: 'fa-circle-play', items: byType('video') },
    ].filter((g) => g.items.length > 0);
    // Status tugas dipisah dari sekadar "sudah mengirim atau belum".
    // Sebelumnya `submitted` bernilai true begitu ada baris jawaban, dan
    // tampilannya menulis "Assignment Completed" - termasuk untuk jawaban yang
    // DITOLAK mentor. Student jadi mengira tugasnya beres padahal harus
    // dikirim ulang.
    const assignments = detail.session.assignments.map((a) => {
      const answer = a.taskAnswers?.[0] ?? null;
      const status: 'not_submitted' | 'in_review' | 'approved' | 'rejected' =
        !answer
          ? 'not_submitted'
          : answer.process === 'approved'
            ? 'approved'
            : answer.process === 'rejected'
              ? 'rejected'
              : 'in_review';
      return { ...a, answer, status, submitted: !!answer };
    });
    const logbook = detail.session.logbooks?.[0] ?? null;

    // Empat langkah yang membentuk satu sesi. Dipakai untuk penanda kemajuan di
    // kepala halaman, supaya student melihat sisa pekerjaannya sekali lihat.
    // Kapabilitas program pemilik sesi ini. Halaman sesi berdiri sendiri,
    // jadi ia menghitung caps-nya sendiri dari course sesi tersebut.
    const sessionCaps = capabilitiesForCourse(
      detail.session?.weeks?.course ?? null,
    );

    const steps = [
      { key: 'attendance', done: detail.attended, available: true },
      {
        key: 'materials',
        done: detail.session.materials.length > 0 && detail.attended,
        available: detail.session.materials.length > 0,
      },
      {
        key: 'assignment',
        // Dihitung dari jawaban yang DISETUJUI, bukan sekadar terkirim - kalau
        // tidak, tugas yang ditolak tetap menghitung sesi ini sebagai beres.
        done:
          assignments.length > 0 &&
          assignments.every((a) => a.status === 'approved'),
        available: assignments.length > 0,
      },
      // Logbook hanya jadi langkah kalau program ini memang memakainya.
      // Tanpa `available`, sesi pada program SPL tidak akan pernah mencapai
      // 100% karena ada satu langkah yang tidak punya jalan diselesaikan.
      {
        key: 'logbook',
        done: detail.logbookDone,
        available: sessionCaps.logbookEnabled,
      },
    ];
    const stepsAvailable = steps.filter((x) => x.available);
    const stepsDone = stepsAvailable.filter((x) => x.done).length;

    return res.render('user/learning/session', {
      user: req.user,
      ...detail,
      caps: sessionCaps,
      materialGroups,
      materialsCount: detail.session.materials.length,
      // Materi baru terbuka setelah student absen pada sesi ini.
      materialsLocked: !detail.attended,
      assignments,
      logbook,
      steps,
      stepsDone,
      stepsTotal: stepsAvailable.length,
      stepsPercent: stepsAvailable.length
        ? Math.round((stepsDone / stepsAvailable.length) * 100)
        : 0,
      bareShell: true,
    });
  }

  @Roles('user')
  @Get('session/:weeksId')
  async getPertemuan(
    @Res() res: Response,
    @Req() req: Request,
    @Param('weeksId') weeksId: string,
  ) {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    const session = await this.coursesService.findSession(weeksId, user.id);
    res.json(session);
  }

  @Roles('user')
  @Get('quiz/:weeksId')
  async getQuiz(
    @Res() res: Response,
    @Param('weeksId') weeksId: string,
    @Req() req: Request,
  ) {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    const quiz = await this.coursesService.findQuiz(weeksId, user.id);
    res.json(quiz);
  }
}
