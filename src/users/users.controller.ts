import {
  HttpException,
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
  UseInterceptors,
  UploadedFile,
  Query,
  UseFilters,
  HttpStatus,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Request, Response } from 'express';
import { UpdatePasswordDto } from './dto/update-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { FileInterceptor } from '@nestjs/platform-express';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { FileUploadExceptionFilter } from 'src/common/filters/file-upload-exception.filter';
import { MulterErrorInterceptor } from 'src/common/interceptors/multer-error.interceptor';
import {
  flashToast,
  flashToastError,
  flashToastInfo,
  flashToastWarning,
} from 'src/common/utils/toast.util';
import { RateLimit } from 'src/common/decorators/rate-limit.decorator';
import { RateLimiterGuard } from 'src/common/guards/rate-limiter.guard';
import {
  capabilitiesForCourse,
  certificateTemplateForCourse,
} from 'src/courses/program-type';
import { DenyRoles } from 'src/common/decorators/deny-roles.decorator';

@UseFilters(FileUploadExceptionFilter)
@UseInterceptors(MulterErrorInterceptor)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // ============================================
  // PUBLIC ROUTES - Forgot & Reset Password (No Auth Required)
  // ============================================
  @DenyRoles('super_admin', 'admin')
  @Get('forgot-password')
  async forgotPasswordPage(
    @Res() res: Response,
    @Req() req: Request,
    @Query('token') token?: string,
    @Query('expired') expired?: string,
  ) {
    if (expired) {
      flashToastInfo(
        req,
        'Verification Time Expired',
        'Verification time has expired. Please submit a new request if you have not reset your password.',
      );
      return res.redirect('/users/forgot-password');
    }

    if (!token) {
      return res.render('forgot-password');
    }

    try {
      const user = await this.usersService.findUserByTokenPassword(token);
      if (user.isVerified) {
        const remainingMs = await this.usersService.tokenPasswordExpired(token);
        if (remainingMs && remainingMs > 0) {
          return res.render('forgot-password', { remainingMs: remainingMs });
        }
      } else {
        flashToastWarning(
          req,
          'Email Not Verified',
          'Please verify your email address first.',
        );
        return res.redirect(
          '/users/send-verify-email?token=' + user.verificationToken,
        );
      }
    } catch {
      // Token tidak ditemukan, expired, atau sudah di-null-kan setelah ganti password
    }

    flashToastInfo(
      req,
      'Verification Time Expired',
      'Verification time has expired. Please submit a new request if you have not reset your password.',
    );
    return res.redirect('/users/forgot-password');
  }

  @Post('forgot-password')
  @UseGuards(RateLimiterGuard)
  @RateLimit({
    limit: 3,
    ttlSeconds: 60,
    message:
      'Terlalu banyak permintaan reset password. Silakan tunggu 1 menit sebelum mencoba kembali.',
  })
  async forgotPassword(
    @Body() forgotPasswordDto: ForgotPasswordDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const token = await this.usersService.forgotPassword(forgotPasswordDto);
      flashToast(
        req,
        'Reset Link Sent',
        'Password reset link has been sent to your email. Please check your inbox.',
      );
      return res.redirect('/users/forgot-password?token=' + token);
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'Your email is not registered';
      flashToastError(req, 'Failed to Send Reset Link', msg);

      try {
        const user = await this.usersService.findUserByEmail(
          forgotPasswordDto.email,
        );
        if (
          user &&
          user.resetPasswordToken &&
          user.resetPasswordExpires &&
          user.resetPasswordExpires > new Date()
        ) {
          return res.redirect(
            '/users/forgot-password?token=' + user.resetPasswordToken,
          );
        }
      } catch {
        // User tidak terdaftar di database, abaikan error pencarian
      }

      return res.redirect('/users/forgot-password');
    }
  }

  @Get('reset-password')
  async resetPasswordPage(
    @Query('token') token: string,
    @Query('email') email: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.usersService.validateResetToken(token);
      return res.render('reset-password', { token });
    } catch {
      const token = await this.usersService.findUserByEmail(email);
      flashToastError(
        req,
        'Invalid Reset Token',
        'Invalid or missing reset token. Please request a new link.',
      );
      return res.redirect(
        '/users/forgot-password?token=' + token.resetPasswordToken,
      );
    }
  }

  @Post('reset-password')
  @UseGuards(RateLimiterGuard)
  @RateLimit({
    limit: 5,
    ttlSeconds: 60,
    message:
      'Terlalu banyak percobaan reset password. Silakan tunggu 1 menit sebelum mencoba kembali.',
  })
  async resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.usersService.resetPassword(resetPasswordDto);
      flashToast(
        req,
        'Password Reset Successful',
        'Your password has been reset successfully! You can now login with your new password.',
      );
      res.redirect('/login');
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'Failed to reset password';
      flashToastError(req, 'Failed to Reset Password', msg);
      res.redirect(`/users/reset-password?token=${resetPasswordDto.token}`);
    }
  }

  // ============================================
  // PUBLIC ROUTES - Verify account (No Auth Required)
  // ============================================

  @Post('send-verify-email')
  @UseGuards(RateLimiterGuard)
  @RateLimit({
    limit: 3,
    ttlSeconds: 60,
    message:
      'Terlalu banyak permintaan pengiriman email verifikasi. Silakan tunggu 1 menit sebelum mencoba kembali.',
  })
  async sendVerifyEmailPage(
    @Res() res: Response,
    @Req() req: Request,
    @Query('token') token: string,
  ) {
    try {
      const currentUser = req.user;
      if (currentUser?.id) {
        await this.usersService.resendVerificationByUser(currentUser.id);
        flashToast(
          req,
          'Verification Email Sent',
          'Verification email has been sent. Please check your inbox.',
        );
        return res.redirect('/users/send-verify-email');
      }

      if (token) {
        await this.usersService.sendVerificationEmail(token);
        flashToast(
          req,
          'Verification Email Sent',
          'Verification email sent successfully. Please check your inbox.',
        );
        return res.redirect('/users/send-verify-email');
      }

      flashToastError(
        req,
        'Authentication Required',
        'Please login to resend verification email.',
      );
      return res.redirect('/login');
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to send verification email';
      flashToastError(req, 'Failed to Send Verification Email', msg);
      return res.redirect('/users/send-verify-email');
    }
  }

  @Post('resend-verification')
  @UseGuards(AuthenticatedGuard)
  async resendVerificationByUser(@Req() req: Request, @Res() res: Response) {
    try {
      const currentUser = req.user;
      if (!currentUser?.id) {
        return res.redirect('/login');
      }

      await this.usersService.resendVerificationByUser(currentUser.id);
      flashToast(
        req,
        'Verification Email Sent',
        'Verification email has been sent. Please check your inbox.',
      );
      return res.redirect('/users/send-verify-email');
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to send verification email';
      flashToastError(req, 'Failed to Send Verification Email', msg);
      return res.redirect('/users/send-verify-email');
    }
  }

  @Get('send-verify-email')
  async sendVerifyEmail(
    @Query('token') token: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      if (token) {
        const remainingMs = await this.usersService.tokenExpired(token);
        const user = await this.usersService.findUserByToken(token);
        return res.render('verify-email', {
          remainingMs: remainingMs,
          user: user,
        });
      }

      const currentUser = req.user;
      if (currentUser?.id) {
        const user = await this.usersService.findOne(currentUser.id);
        if (!user) {
          return res.redirect('/login');
        }
        if (user.isVerified) {
          return res.redirect(
            user.role === 'user' ? '/users/profile' : '/dashboard',
          );
        }

        let remainingMs = 0;
        if (
          user.verificationToken &&
          user.verificationTokenExpires &&
          user.verificationTokenExpires > new Date()
        ) {
          remainingMs = user.verificationTokenExpires.getTime() - Date.now();
        }

        return res.render('verify-email', {
          remainingMs: remainingMs,
          user: user,
        });
      }

      flashToastError(
        req,
        'Authentication Required',
        'Please login first to access the verification page.',
      );
      return res.redirect('/login');
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to load verification page.';
      flashToastError(req, 'Verification Error', msg);
      return res.render('verify-email');
    }
  }

  @Get('verify-email')
  async verifyEmail(
    @Query('token') token: string,
    @Query('email') email: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.usersService.verifyEmail(token);
      flashToast(
        req,
        'Email Verified',
        'Email verified successfully! You can now login.',
      );
      return res.redirect('/users/verify-email-success');
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Email verification failed or token has expired.';
      flashToastError(req, 'Verification Failed', msg);
      return res.redirect('/login');
    }
  }

  @Get('verify-email-success')
  verifyEmailSuccess(@Res() res: Response) {
    return res.render('verify-email-success');
  }

  @Get('verify-email-change')
  async verifyEmailChange(
    @Query('token') token: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const fallbackRedirect = req.user
      ? req.user.role === 'user'
        ? '/users/profile?tab=profile'
        : '/users/profile'
      : '/login';

    try {
      await this.usersService.verifyEmailChange(token);
      flashToast(
        req,
        'Email Updated',
        'Your new email address has been verified and updated.',
      );
      return res.redirect(fallbackRedirect);
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Email verification failed or token has expired.';
      flashToastError(req, 'Email Verification Failed', msg);
      return res.redirect(fallbackRedirect);
    }
  }

  // ============================================
  // PROTECTED ROUTES - Require Authentication
  // ============================================

  @UseGuards(AuthenticatedGuard)
  @Roles('super_admin')
  @Post()
  @UseInterceptors(
    FileInterceptor('profile', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    minWidth: 300,
    maxWidth: 2000,
    minHeight: 300,
    maxHeight: 2000,
    maxSize: 5 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
    folder: 'profile_user',
    skipTransformation: true,
  })
  async create(
    @Body() createUserDto: CreateUserDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      createUserDto.confirm_password =
        createUserDto.confirm_password || createUserDto.password;
      const uploadedProfile = (req.body as { uploadedImageUrls?: string[] })
        ?.uploadedImageUrls?.[0];
      if (uploadedProfile) {
        createUserDto.profile = uploadedProfile;
      }
      await this.usersService.create(createUserDto);
      flashToast(
        req,
        'User Created',
        'The new user account has been created and verification email sent.',
      );
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.json({ success: true, redirect: '/users' });
      }
      return res.redirect('/users');
    } catch (error: unknown) {
      const errorMessage =
        (error instanceof Error ? error.message : null) ||
        'Failed to create user';

      if (req.xhr || req.headers.accept?.includes('application/json')) {
        const normalizedMessage = errorMessage.toLowerCase();
        return res.status(HttpStatus.BAD_REQUEST).json({
          success: false,
          message: errorMessage,
          field: normalizedMessage.includes('email')
            ? 'email'
            : normalizedMessage.includes('username')
              ? 'username'
              : undefined,
        });
      }

      flashToastError(req, 'Failed to Create User', errorMessage);
      return res.redirect('/users/formCreate');
    }
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile')
  async profile(@Res() res: Response, @Req() req: Request) {
    if (!req.user) {
      return res.redirect('/login');
    }
    const user = await this.usersService.findOne(req.user.id);
    if (!user) {
      return res.redirect('/login');
    }
    const hasBiodata = Boolean(user.biodata?.fullName?.trim());

    if (user.role === 'admin' || user.role === 'super_admin') {
      return res.render('user/user_profile/index', {
        user,
        hasBiodata,
        initialSection: 'profile',
        bareShell: true,
      });
    }

    const requestedCourseId =
      typeof req.query.courseId === 'string' ? req.query.courseId : '';
    let initialSection =
      typeof req.query.tab === 'string' && req.query.tab
        ? req.query.tab
        : 'dashboard';

    const programSections = [
      'uiux',
      'presentation',
      'assignment',
      'quiz',
      'course-portfolio',
      'portfolio-guide',
      'logbook',
      'certificate',
      'group-class',
      'quiz-start',
      'detail-program',
    ];
    const isProgramSec =
      programSections.includes(initialSection) || Boolean(requestedCourseId);

    if (isProgramSec) {
      const [userWithCourses, logbooks, portfolio, certificateCourseIds] =
        await Promise.all([
          this.usersService.findWithCourses(req.user.id),
          this.usersService.findAllLogbooks(req.user.id),
          this.usersService.findPortfolio(req.user.id),
          this.usersService.findCertificateCourseIds(req.user.id),
        ]);
      const portfolioCourseIds = portfolio
        .map((item) => item.course?.id)
        .filter((courseId): courseId is string => Boolean(courseId));
      const course = (userWithCourses?.userCourses ?? []).map(
        (uc) => uc.course,
      );
      const certificateTemplates = Object.fromEntries(
        course.map((item) => [item.id, certificateTemplateForCourse(item)]),
      );
      const category = [
        ...new Map(
          course
            .filter((c) => c.category)
            .map((c) => [c.category.id, c.category]),
        ).values(),
      ];
      const courseType = [
        ...new Map(
          course
            .filter((c) => c.courseType)
            .map((c) => [c.courseType.id, c.courseType]),
        ).values(),
      ];
      const activeCourse =
        course.find((c) => c.id === requestedCourseId) ??
        (initialSection === 'certificate'
          ? course.find(
              (c) =>
                certificateCourseIds.includes(c.id) ||
                portfolioCourseIds.includes(c.id),
            )
          : null) ??
        course[0] ??
        null;
      const stats = null;
      const activeCourseCompleted = !!userWithCourses?.userCourses?.find(
        (uc) => uc.course?.id === activeCourse?.id && uc.progress,
      );
      const caps = capabilitiesForCourse(activeCourse);

      if (initialSection === 'portfolio' && requestedCourseId) {
        initialSection = 'course-portfolio';
      }
      if (
        initialSection === 'assignment' &&
        !caps.finalAssignment &&
        caps.structure !== 'weeks'
      ) {
        initialSection = 'dashboard';
      }
      const programCaps = Object.fromEntries(
        course.map((c) => [c.id, capabilitiesForCourse(c)]),
      );

      return res.render('user/user_profile/index', {
        user,
        userWithCourses,
        logbooks,
        portfolio,
        portfolioCourseIds,
        certificateCourseIds,
        hasBiodata,
        certificateTemplates,
        course,
        category,
        courseType,
        initialSection,
        stats,
        activeCourse,
        activeCourseCompleted,
        caps,
        programCaps,
        bareShell: true,
      });
    }

    const userWithCourses = await this.usersService.findWithCourses(
      req.user.id,
    );
    const course = (userWithCourses?.userCourses ?? []).map((uc) => uc.course);
    const certificateTemplates = Object.fromEntries(
      course.map((item) => [item.id, certificateTemplateForCourse(item)]),
    );
    const programCaps = Object.fromEntries(
      course.map((c) => [c.id, capabilitiesForCourse(c)]),
    );
    const activeCourse = course[0] ?? null;
    const caps = capabilitiesForCourse(activeCourse);

    let dashboardStats: Record<string, unknown> | null = null;
    let ongoingCourses: unknown[] = [];
    let programComposition: unknown[] = [];
    let portfolio: unknown[] = [];

    if (initialSection === 'dashboard') {
      const dbData = await this.usersService.getDashboardData(req.user.id);
      dashboardStats = dbData.dashboardStats;
      ongoingCourses = dbData.ongoingCourses;
      programComposition = dbData.programComposition;
      portfolio = await this.usersService.findPortfolio(req.user.id);
    }

    // Default fast shell render for sidebar navigation
    return res.render('user/user_profile/index', {
      user,
      hasBiodata,
      userWithCourses,
      course,
      certificateTemplates,
      programCaps,
      activeCourse,
      caps,
      initialSection,
      dashboardStats,
      ongoingCourses,
      programComposition,
      portfolio,
      bareShell: true,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/fragment/dashboard')
  async dashboardFragment(@Req() req: Request, @Res() res: Response) {
    if (!req.user) return res.send('');
    const user = await this.usersService.findOne(req.user.id);
    const { dashboardStats, ongoingCourses, programComposition } =
      await this.usersService.getDashboardData(req.user.id);
    const portfolio = await this.usersService.findPortfolio(req.user.id);
    const userWithCourses = await this.usersService.findWithCourses(
      req.user.id,
    );

    return res.render('partials/user/sidebar_user_profile/dashboard/index', {
      user,
      dashboardStats,
      ongoingCourses,
      programComposition,
      portfolio,
      userWithCourses,
      layout: false,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/fragment/profile')
  async profileFragment(@Req() req: Request, @Res() res: Response) {
    if (!req.user) return res.send('');
    const user = await this.usersService.findOne(req.user.id);
    return res.render('partials/user/sidebar_user_profile/profile/index', {
      user,
      layout: false,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/fragment/password')
  async passwordFragment(@Req() req: Request, @Res() res: Response) {
    if (!req.user) return res.send('');
    const user = await this.usersService.findOne(req.user.id);
    return res.render('partials/components/ui/profile/change_password/index', {
      user,
      hasPassword: Boolean(user.password),
      isTab: true,
      layout: false,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/fragment/learning')
  async learningFragment(@Req() req: Request, @Res() res: Response) {
    if (!req.user) return res.send('');
    const userWithCourses = await this.usersService.findWithCourses(
      req.user.id,
    );
    const course = (userWithCourses?.userCourses ?? []).map((uc) => uc.course);
    const category = [
      ...new Map(
        course
          .filter((c) => c.category)
          .map((c) => [c.category.id, c.category]),
      ).values(),
    ];
    const courseType = [
      ...new Map(
        course
          .filter((c) => c.courseType)
          .map((c) => [c.courseType.id, c.courseType]),
      ).values(),
    ];

    const cookies = req.cookies as { lang?: string } | undefined;
    const lang = cookies?.lang || (res.locals?.lang as string) || 'en';

    return res.render('partials/user/sidebar_user_profile/my_learning/index', {
      user: req.user,
      category,
      courseType,
      lang,
      layout: false,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/fragment/portfolio')
  async portfolioFragment(@Req() req: Request, @Res() res: Response) {
    if (!req.user) return res.send('');
    const [portfolio, userWithCourses, portfolioTypeOptions] =
      await Promise.all([
        this.usersService.findPortfolio(req.user.id),
        this.usersService.findWithCourses(req.user.id),
        this.usersService.findPortfolioTypeOptions(),
      ]);
    return res.render(
      'partials/user/sidebar_user_profile/profile_portfolio/index',
      {
        user: req.user,
        portfolio,
        portfolioTypeOptions,
        userWithCourses,
        layout: false,
      },
    );
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/fragment/history-payment')
  historyPaymentFragment(@Req() req: Request, @Res() res: Response) {
    if (!req.user) return res.send('');
    return res.render(
      'partials/user/sidebar_user_profile/history_payment/index',
      {
        user: req.user,
        layout: false,
      },
    );
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/password')
  async editPassword(@Res() res: Response, @Req() req: Request) {
    // bareShell mematikan navbar dan footer publik di layouts/main.hbs. Tanpa ini
    // student yang membuka halaman ini langsung mendapat chrome landing di tengah
    // area login, sementara admin tetap memakai sidebar CMS-nya sendiri.
    const user = req.user
      ? await this.usersService.findOne(req.user.id)
      : undefined;
    return res.render('user/user_profile/password', {
      user: user ?? req.user,
      hasPassword: Boolean(user?.password),
      bareShell: true,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/info_account')
  editInfoAkun(@Res() res: Response) {
    return res.redirect('/users/profile');
  }

  @Roles('super_admin')
  @Get()
  findAll(@Res() res: Response, @Req() req: Request) {
    // const users = await this.usersService.findAll();
    res.render('super_admin/user/index', { user: req.user });
  }

  @Roles('super_admin')
  @Get('filter')
  async filterUsers(
    @Res() res: Response,
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const currentPage = Math.max(1, parseInt(page || '1', 10) || 1);
    const itemsPerPage = Math.min(100, Math.max(1, parseInt(limit || '5', 10) || 5));

    const result = await this.usersService.findAllPaginated({
      search: search || undefined,
      role: role || undefined,
      status: status || undefined,
      page: currentPage,
      limit: itemsPerPage,
    });

    return res.json({
      data: result.data,
      totalItems: result.total,
      totalPages: Math.ceil(result.total / itemsPerPage),
      currentPage,
    });
  }

  @Roles('super_admin')
  @Get('formEdit/:userId')
  async formEdit(
    @Param('userId') userId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const users = await this.usersService.findOne(userId);
    res.render('super_admin/user/edit', { user: req.user, users });
  }

  @Roles('super_admin')
  @Get('formCreate')
  formCreate(@Res() res: Response, @Req() req: Request) {
    res.render('super_admin/user/create', { user: req.user });
  }

  @Roles('user', 'admin', 'super_admin')
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    const profileRedirect =
      req.user?.role === 'user'
        ? '/users/profile?tab=profile'
        : '/users/profile';
    const isJsonRequest = Boolean(
      req.headers['content-type']?.includes('application/json') ||
      req.headers.accept?.includes('application/json'),
    );

    try {
      if (req.user!.id == id) {
        // Status verifikasi hanya boleh diubah Super Admin lewat
        // PATCH /users/super_admin/:userId — bukan dari update profil sendiri.
        delete updateUserDto.isVerified;
        const result = await this.usersService.updateSelfAccount(
          id,
          updateUserDto,
        );
        if (result.emailVerificationSent && result.pendingEmail) {
          flashToastInfo(
            req,
            'Verify New Email',
            `A verification link has been sent to ${result.pendingEmail}. Your current email remains active until verified.`,
          );
        } else {
          flashToast(
            req,
            'Account Updated',
            'The changes to your account have been saved.',
          );
        }
        return res.redirect(profileRedirect);
      } else {
        if (isJsonRequest) {
          return res
            .status(HttpStatus.FORBIDDEN)
            .json({ message: 'Failed to update user' });
        }
        req.flash('error', 'Failed to update user');
        return res.redirect(profileRedirect);
      }
    } catch (error: unknown) {
      const msg =
        (error instanceof Error ? error.message : null) ||
        'Failed to update user';
      if (isJsonRequest) {
        return res.status(HttpStatus.BAD_REQUEST).json({ message: msg });
      }
      flashToastError(req, 'Failed to Update Account', msg);
      return res.redirect(profileRedirect);
    }
  }

  @Roles('super_admin')
  @Patch('super_admin/:userId')
  @UseInterceptors(
    FileInterceptor('profile', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    minWidth: 300,
    maxWidth: 2000,
    minHeight: 300,
    maxHeight: 2000,
    maxSize: 5 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
    folder: 'profile_user',
    skipTransformation: true,
  })
  async updateAdmin(
    @UploadedFile() profile: Express.Multer.File,
    @Param('userId') userId: string,
    @Res() res: Response,
    @Body() updateUserDto: UpdateUserDto,
    @Req() req: Request,
  ) {
    try {
      const user = await this.usersService.findOne(userId);
      let oldProfile: string | null | undefined;
      if (profile) {
        // Preserve existing profile to delete after successful DB update
        oldProfile = user.profile ?? null;
        const body = req.body as { uploadedImageUrls?: string[] };
        updateUserDto.profile = body.uploadedImageUrls?.[0];
      }
      // Form Edit User multipart mengirim 'true' | 'false' sebagai string.
      // Belum ada global ValidationPipe, jadi coerce manual sebelum disimpan
      // (string 'false' bersifat truthy di JS).
      if (updateUserDto.isVerified !== undefined) {
        updateUserDto.isVerified = `${updateUserDto.isVerified}` === 'true';
      }
      await this.usersService.update(userId, updateUserDto);
      // Delete old profile image after successful DB update
      if (oldProfile) {
        await this.usersService.deleteFile(oldProfile);
      }
      flashToast(
        req,
        'User Updated',
        'The changes to this user account have been saved.',
      );
      res.redirect('/users');
    } catch (error: unknown) {
      req.flash(
        'error',
        (error instanceof Error ? error.message : null) ||
          'User failed to update',
      );
      res.redirect('/users');
    }
  }

  @Roles('user', 'admin', 'super_admin')
  @Patch('password/:id')
  async updatePassword(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
    @Body() updatePasswordDto: UpdatePasswordDto,
  ) {
    try {
      if (req.user!.id == id) {
        await this.usersService.updatePassword(id, updatePasswordDto);
        flashToast(
          req,
          'Password Updated',
          'Your password has been changed successfully.',
        );
        res.redirect(
          req.user?.role === 'user'
            ? '/users/profile?tab=password'
            : '/users/profile',
        );
      } else {
        flashToastError(
          req,
          'Password not changed',
          'You can only change the password of your own account.',
        );
        res.redirect(
          req.user?.role === 'user'
            ? '/users/profile?tab=password'
            : '/users/profile',
        );
      }
    } catch (error: unknown) {
      // Pesan dari assertStrongPassword dan dari pemeriksaan password lama
      // sudah menjelaskan dirinya sendiri, jadi diteruskan apa adanya.
      flashToastError(
        req,
        'Password not changed',
        (error instanceof Error ? error.message : null) ||
          'Please try again in a moment.',
      );
      res.redirect(
        req.user?.role === 'user'
          ? '/users/profile?tab=password'
          : '/users/profile',
      );
    }
  }

  @Roles('user', 'admin', 'super_admin')
  @Patch('update/profile/:userId')
  @UseInterceptors(
    FileInterceptor('profile', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage({
    maxSize: 5 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
    folder: 'profile_user',
    skipTransformation: true,
  })
  async updateProfile(
    @Param('userId') userId: string,
    @Res() res: Response,
    @Body() updateProfileDto: UpdateProfileDto,
    @UploadedFile() profile: Express.Multer.File,
    @Req() req: Request,
  ) {
    try {
      const user = await this.usersService.findOne(userId);
      if (profile) {
        if (user.profile) {
          await this.usersService.deleteFile(user.profile);
        }
        const uploadedUrls = (req.body as { uploadedImageUrls?: string[] })
          .uploadedImageUrls;
        if (uploadedUrls && uploadedUrls[0]) {
          updateProfileDto.profile = uploadedUrls[0];
        }
      }

      const userIdNum = String(userId);

      if (req.user!.id === userIdNum) {
        await this.usersService.updateProfile(userIdNum, updateProfileDto);
        flashToast(
          req,
          'Profile Updated',
          'The changes to your profile have been saved.',
        );
        res.redirect(
          req.user?.role === 'user'
            ? '/users/profile?tab=profile'
            : '/users/profile',
        );
      } else {
        req.flash('error', 'update profile failed');
        res.redirect(
          req.user?.role === 'user'
            ? '/users/profile?tab=profile'
            : '/users/profile',
        );
      }
    } catch (error: unknown) {
      req.flash(
        'error',
        (error instanceof Error ? error.message : null) ||
          'update profile failed',
      );
      res.redirect(
        req.user?.role === 'user'
          ? '/users/profile?tab=profile'
          : '/users/profile',
      );
    }
  }

  @Roles('super_admin')
  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const user = await this.usersService.findOne(id);
      if (!user) {
        req.flash('error', 'User not found');
        res.redirect('/users');
      }
      if (user.profile) {
        await this.usersService.deleteFile(user.profile);
      }

      await this.usersService.remove(id);

      flashToast(
        req,
        'User Deleted',
        'The user account has been permanently removed',
      );
      res.redirect('/users');
    } catch (error: unknown) {
      req.flash(
        'error',
        (error instanceof Error ? error.message : null) ||
          'Failed to delete user',
      );
      res.redirect('/users');
    }
  }

  @Roles('super_admin')
  @Post('resend-verification/:id')
  async resendVerification(@Param('id') id: string, @Res() res: Response) {
    try {
      await this.usersService.resendVerificationByAdmin(id);
      return res.status(HttpStatus.OK).json({
        success: true,
        message: 'Verification email resent successfully.',
      });
    } catch (error: unknown) {
      const status =
        error instanceof HttpException
          ? error.getStatus()
          : HttpStatus.INTERNAL_SERVER_ERROR;
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to resend verification email.';
      return res.status(status).json({
        success: false,
        message: msg,
      });
    }
  }
}
