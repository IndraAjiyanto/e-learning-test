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
  NotFoundException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { CoursesService } from './courses.service';
import { CourseStatus } from 'src/entities/types/course-status';
import { UpdateCoursesDto } from './dto/update-courses.dto';
import {
  buildLinkPreviewMeta,
  extractCourseErrorMessage,
} from './mappers/create-course.mapper';
import { Roles } from 'src/common/decorators/roles.decorator';
import { DenyRoles } from 'src/common/decorators/deny-roles.decorator';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { ValidateAudio } from 'src/common/decorators/validate-audio.decorator';
import { ValidateAudioInterceptor } from 'src/common/interceptors/validate-audio.interceptor';
import { FileUploadExceptionFilter } from 'src/common/filters/file-upload-exception.filter';
import { MulterErrorInterceptor } from 'src/common/interceptors/multer-error.interceptor';

const PROGRAM_BANNER_IMAGE_OPTIONS = {
  minWidth: 1900,
  maxWidth: 1920,
  minHeight: 1000,
  maxHeight: 1080,
  folder: 'program',
  maxSize: 10 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
};

@UseFilters(FileUploadExceptionFilter)
@UseInterceptors(MulterErrorInterceptor)
@Controller('program')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  private wantsJsonResponse(req: Request): boolean {
    return Boolean(
      req.xhr ||
      (req.headers.accept &&
        req.headers.accept.includes('application/json') &&
        !req.headers.accept.includes('text/html')),
    );
  }

  @Roles('admin', 'super_admin')
  @Post()
  @UseInterceptors(
    FileInterceptor('image', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(PROGRAM_BANNER_IMAGE_OPTIONS)
  async create(
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.coursesService.createFromPayload(body, req.user);
      flashToast(
        req,
        'Program Created',
        'The new program has been added successfully.',
      );
      res.redirect('/program');
    } catch (error: unknown) {
      req.flash(
        'error',
        extractCourseErrorMessage(error, 'program failed created'),
      );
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
      const imageUrl = (req.body as { uploadedImageUrls?: string[] })
        ?.uploadedImageUrls?.[0];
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
      file: { url: body.url },
    });
  }

  @Roles('admin', 'super_admin', 'user')
  @Get('fetch-link')
  fetchLink(@Query('url') url: string, @Res() res: Response) {
    return res.json(buildLinkPreviewMeta(url));
  }

  @Roles('super_admin')
  @Post('delete-all')
  async removeAllPost(
    @Body('redirectUrl') redirectUrl: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const wantsJson = this.wantsJsonResponse(req);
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
        return res.status(400).json({ success: false, message: msg });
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
    @Body('ids') rawIds: unknown,
    @Body('redirectUrl') redirectUrl: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const wantsJson = this.wantsJsonResponse(req);
    try {
      const result = await this.coursesService.removeManyByRawIds(rawIds);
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
        return res.status(400).json({ success: false, message: msg });
      }
      flashToastError(req, 'Failed to Delete', msg);
      return res.redirect(redirectUrl || req.header('Referer') || '/program');
    }
  }

  @Roles('super_admin')
  @Delete('bulk-delete')
  async removeManyDelete(
    @Body('ids') rawIds: unknown,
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
  @ValidateImage(PROGRAM_BANNER_IMAGE_OPTIONS)
  async createKelas(
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
    @Req() req: Request,
    @Param('categoryId', new ParseUUIDPipe({ optional: true }))
    categoryId: string,
  ) {
    try {
      await this.coursesService.createFromPayload(body, req.user, categoryId);
      flashToast(
        req,
        'Program Created',
        'The new program has been added to this category.',
      );
      res.redirect(`/category/${categoryId}`);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractCourseErrorMessage(error, 'program failed created'),
      );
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
    const data = await this.coursesService.getAdminIndexData(req.user!);
    res.render('admin/course/index', {
      user: req.user,
      ...data,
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
    const result = await this.coursesService.filterAdminCourses(
      { search, alphabet, status, process, mentor, category, page, limit },
      req.user!,
    );
    return res.json(result);
  }

  @Roles('admin', 'super_admin')
  @Get('/create')
  async formCreate(@Res() res: Response, @Req() req: Request) {
    const lookups = await this.coursesService.getCreateFormLookups();
    return res.render('admin/course/create', {
      user: req.user,
      ...lookups,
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
    const lookups = await this.coursesService.getCreateFormLookups();
    return res.render('admin/course/formCreate', {
      user: req.user,
      ...lookups,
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
    const result =
      await this.coursesService.getCreateFinalAssignmentFormData(courseId);
    if (result.status === 'redirect') {
      return res.redirect(result.redirectUrl);
    }
    return res.render('admin/course/create_final_assignment', {
      user: req.user,
      course: result.course,
      courseId: result.courseId,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/portfolio-guide/:courseId')
  async portfolioGuideForm(
    @Param('courseId') courseId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const data = await this.coursesService.getPortfolioGuideFormData(courseId);
    return res.render('admin/course/portfolio_guide', {
      user: req.user,
      ...data,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/portfolio-guide/detail/:courseId')
  async portfolioGuideDetail(
    @Param('courseId') courseId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result =
      await this.coursesService.getPortfolioGuideDetailData(courseId);
    if (result.status === 'course_not_found') {
      req.flash('error', 'Program not found');
      return res.redirect('/program');
    }
    if (result.status === 'guide_not_found') {
      return res.redirect(`/program/portfolio-guide/${courseId}`);
    }
    return res.render('admin/course/detail_portfolio_guide', {
      user: req.user,
      course: result.course,
      guide: result.guide,
      portfolioGuideLocked: result.portfolioGuideLocked,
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
      const result =
        await this.coursesService.deletePortfolioGuideIfUnlocked(courseId);
      if (result.locked) {
        flashToastError(
          req,
          'Cannot Delete Portfolio Guide',
          'Portfolio guide cannot be deleted because participants have already uploaded their portfolios.',
        );
        return res.redirect(`/program/portfolio-guide/detail/${courseId}`);
      }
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
    try {
      const result = await this.coursesService.saveFinalAssignment(
        courseId,
        req.body as Record<string, unknown>,
      );
      if (!result.supported) {
        return res.redirect(`/program/detail/program/admin/${courseId}`);
      }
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
    const result =
      await this.coursesService.getEditFinalAssignmentFormData(courseId);
    if (result.status === 'unsupported') {
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
    if (result.status === 'locked') {
      flashToastError(
        req,
        'Cannot Edit Final Assignment',
        'Final assignment cannot be edited because a user has already completed it.',
      );
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
    return res.render('admin/course/edit_final_assignment', {
      user: req.user,
      course: result.course,
      courseId: result.courseId,
      finalAssignment: result.finalAssignment,
    });
  }

  @Roles('admin', 'super_admin')
  @Post('/edit-final-assignment/:courseId')
  async updateFinalAssignment(
    @Res() res: Response,
    @Req() req: Request,
    @Param('courseId') courseId: string,
  ) {
    try {
      const result = await this.coursesService.saveFinalAssignment(
        courseId,
        req.body as Record<string, unknown>,
      );
      if (!result.supported) {
        return res.redirect(`/program/detail/program/admin/${courseId}`);
      }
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
    const result =
      await this.coursesService.getDetailFinalAssignmentData(courseId);
    if (!result.supported) {
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
    return res.render('admin/course/detail_final_assignment', {
      user: req.user,
      course: result.course,
      courseId: result.courseId,
      finalAssignment: result.finalAssignment,
      submissions: result.submissions,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('/edit-syllabus/:id')
  formEditSyllabus(@Res() res: Response, @Param('id') id: string) {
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
  formCreateQuizSyllabus(@Res() res: Response, @Param('id') id: string) {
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
    const data = await this.coursesService.getAddUserFormData(courseId);
    return res.render('admin/course/addUser', {
      user: req.user,
      ...data,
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
    const data = await this.coursesService.getEditFormData(courseId);
    if (!data) {
      req.flash('error', 'Program not found');
      return res.redirect('/program');
    }

    return res.render('admin/course/edit', {
      ...data,
      user: req.user,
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
  @Get('/userProgram/:courseId/progress/all')
  async getAllUsersProgress(
    @Param('courseId', new ParseUUIDPipe()) courseId: string,
    @Res() res: Response,
  ) {
    const data = await this.coursesService.getCourseAllUsersProgress(courseId);
    res.json(data);
  }

  @Roles('super_admin', 'admin')
  @Get('/userProgram/:courseId/:userId/progress')
  async getSingleUserProgress(
    @Param('courseId', new ParseUUIDPipe()) courseId: string,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Res() res: Response,
  ) {
    const data = await this.coursesService.getCourseUserProgressJson(
      courseId,
      userId,
    );
    res.json(data);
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
    const summary =
      await this.coursesService.getCourseInstallmentSummary(courseId);
    res.json(summary);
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
  @Get('/detail/program/admin/:courseId/user/:userId')
  async userProgressDetail(
    @Param('courseId', new ParseUUIDPipe()) courseId: string,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const progress = await this.coursesService.getCourseUserProgress(
        courseId,
        userId,
      );
      return res.render('admin/course/user_progress', {
        user: req.user,
        ...progress,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'User progress not found';
      req.flash('error', message);
      if (message === 'Program not found') {
        return res.redirect('/program');
      }
      return res.redirect(`/program/detail/program/admin/${courseId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Get('/detail/program/admin/:courseId')
  async detailKelas(
    @Param('courseId') courseId: string,
    @Query('categoryId') categoryId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.coursesService.getAdminCourseDetailView(
      courseId,
      req.user!.role,
      categoryId,
    );
    if (result.status === 'not_found') {
      req.flash('error', 'Program not found');
      return res.redirect('/program');
    }
    return res.render(result.view, {
      user: req.user,
      ...result.data,
    });
  }

  @Roles('user')
  @Get('myProgram/:id')
  async myCourse(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
    @Req() req: Request,
    @Query('courseId') courseId?: string,
  ) {
    const tab = typeof req.query.tab === 'string' ? req.query.tab : undefined;
    const viewData = await this.coursesService.getMyProgramShellData(
      id,
      req.user!.id,
      { courseId, tab },
    );
    return res.render('user/user_profile/index', {
      ...viewData,
      user: req.user,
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
    const fragment = await this.coursesService.getStartLearningFragmentView(
      id,
      courseId,
    );
    if (!fragment) {
      return res.send('');
    }
    const lang =
      (res.locals?.lang as string) ||
      (req.cookies as { lang?: string } | undefined)?.lang ||
      'id';

    return res.render(fragment.view, {
      ...fragment.data,
      user: req.user,
      lang,
      layout: false,
    });
  }

  @Roles('user')
  @Get('myProgram/:id/fragment/portfolio-guide')
  async myCoursePortfolioGuideFragment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
    @Query('courseId') courseId?: string,
  ) {
    const data = await this.coursesService.getPortfolioGuideFragmentData(
      id,
      courseId,
    );
    return res.render(
      'partials/user/sidebar_user_profile/my_learning/start_learning/portfolio_guide/index',
      {
        ...data,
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
    const data = await this.coursesService.getDetailProgramFragmentData(
      id,
      courseId,
    );
    return res.render(
      'partials/user/sidebar_user_profile/my_learning/start_learning/detail_program/index',
      {
        ...data,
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
    const data = await this.coursesService.getAssignmentFragmentData(
      id,
      courseId,
    );
    return res.render('partials/user/sidebar_user_profile/assignment/index', {
      ...data,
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
    const data = await this.coursesService.getWeeklyTabFragmentData(
      id,
      courseId,
    );
    return res.render(
      'partials/user/sidebar_user_profile/my_learning/start_learning/attendance/index',
      {
        ...data,
        user: req.user,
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
    const data = await this.coursesService.getWeeklyTabFragmentData(
      id,
      courseId,
    );
    return res.render(
      'partials/user/sidebar_user_profile/my_learning/start_learning/quiz/index',
      {
        ...data,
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
    const result = await this.coursesService.getAuthenticatedProgramDetailView(
      courseId,
      req.user!.id,
    );
    return res.render(result.view, {
      ...result.data,
      user: req.user,
    });
  }

  @DenyRoles('super_admin', 'admin')
  @Get(':id')
  async detail(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.coursesService.getPublicProgramDetailView(
      id,
      req.user?.id,
    );
    if (result.status === 'enrolled_redirect') {
      return res.redirect(result.redirectUrl);
    }
    return res.render(result.view, {
      ...result.data,
      ...(req.user ? { user: req.user } : {}),
    });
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
  @ValidateImage(PROGRAM_BANNER_IMAGE_OPTIONS)
  async update(
    @UploadedFile() gambar: Express.Multer.File,
    @Param('courseId') courseId: string,
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.coursesService.updateFromPayload(
        courseId,
        (req.body ?? body) as Record<string, unknown>,
        req.user,
        Boolean(gambar),
      );
      flashToast(
        req,
        'Changes Saved',
        'The program information has been updated.',
      );
      res.redirect(`/program/detail/program/admin/${courseId}`);
    } catch (error: unknown) {
      const errorMessage = extractCourseErrorMessage(
        error,
        'failed update program',
      );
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
      await this.coursesService.removeWithAssets(courseId, false);
      return res.json({
        success: true,
        message: 'Program has been successfully deleted.',
      });
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        return res
          .status(404)
          .json({ success: false, message: 'Program not found' });
      }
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
      await this.coursesService.removeWithAssets(courseId);
      flashToast(
        req,
        'Program Deleted',
        'The program has been permanently removed.',
      );
      return res.redirect(previous || '/program');
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        flashToastError(req, 'Program Not Found', 'Program not found');
        return res.redirect(previous || '/program');
      }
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
    @Body('userIds') rawUserIds: unknown,
    @Body('ids') rawIds: unknown,
    @Body('redirectUrl') redirectUrl: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const wantsJson = this.wantsJsonResponse(req);
    try {
      const count = await this.coursesService.removeMultipleCourseUsersByRawIds(
        rawUserIds ?? rawIds,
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
        return res.status(400).json({ success: false, message: msg });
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
    @Body('userIds') rawUserIds: unknown,
    @Body('ids') rawIds: unknown,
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

  // WAJIB dideklarasikan SEBELUM `session/:weeksId` agar "detail" tidak tertelan param weeksId.
  @Roles('user')
  @Get('session/detail/:sessionId')
  async sessionDetail(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.coursesService.getSessionDetailViewData(
      sessionId,
      req.user!.id,
    );

    if (!result.unlocked) {
      req.flash(
        'error',
        'Complete the previous session before opening this one.',
      );
      return res.redirect(result.redirectUrl);
    }

    return res.render('user/learning/session', {
      user: req.user,
      ...result.data,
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
