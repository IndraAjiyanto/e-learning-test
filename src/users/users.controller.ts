import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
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
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { DenyRoles } from 'src/common/decorators/deny-roles.decorator';
import { RateLimit } from 'src/common/decorators/rate-limit.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { FileUploadExceptionFilter } from 'src/common/filters/file-upload-exception.filter';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { RateLimiterGuard } from 'src/common/guards/rate-limiter.guard';
import { MulterErrorInterceptor } from 'src/common/interceptors/multer-error.interceptor';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import {
  flashToast,
  flashToastError,
  flashToastInfo,
  flashToastWarning,
} from 'src/common/utils/toast.util';
import { CreateUserDto } from './dto/create-user.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdatePasswordDto } from './dto/update-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import {
  buildCreateUserErrorPayload,
  extractUploadedImageUrl,
  extractUserErrorMessage,
  resolveProfileRedirectUrl,
} from './mappers/user.mapper';
import { UsersService } from './users.service';

const ADMIN_PROFILE_IMAGE_OPTIONS = {
  minWidth: 300,
  maxWidth: 2000,
  minHeight: 300,
  maxHeight: 2000,
  maxSize: 5 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
  folder: 'profile_user',
  skipTransformation: true,
};

const SELF_PROFILE_IMAGE_OPTIONS = {
  maxSize: 5 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
  folder: 'profile_user',
  skipTransformation: true,
};

@UseFilters(FileUploadExceptionFilter)
@UseInterceptors(MulterErrorInterceptor)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  private isAjaxOrJsonAccept(req: Request): boolean {
    return Boolean(req.xhr || req.headers.accept?.includes('application/json'));
  }

  private isJsonPayloadOrAccept(req: Request): boolean {
    return Boolean(
      req.headers['content-type']?.includes('application/json') ||
      req.headers.accept?.includes('application/json'),
    );
  }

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
    const result = await this.usersService.resolveForgotPasswordPage(
      token,
      expired,
    );

    if (result.action === 'render') {
      return result.data
        ? res.render('forgot-password', result.data)
        : res.render('forgot-password');
    }

    if (result.action === 'unverified_redirect') {
      flashToastWarning(
        req,
        'Email Not Verified',
        'Please verify your email address first.',
      );
      return res.redirect(result.redirectUrl);
    }

    flashToastInfo(
      req,
      'Verification Time Expired',
      'Verification time has expired. Please submit a new request if you have not reset your password.',
    );
    return res.redirect(result.redirectUrl);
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
    const result =
      await this.usersService.requestPasswordReset(forgotPasswordDto);

    if (result.ok) {
      flashToast(
        req,
        'Reset Link Sent',
        'Password reset link has been sent to your email. Please check your inbox.',
      );
      return res.redirect(result.redirectUrl);
    }

    flashToastError(req, 'Failed to Send Reset Link', result.message);
    return res.redirect(result.redirectUrl);
  }

  @Get('reset-password')
  async resetPasswordPage(
    @Query('token') token: string,
    @Query('email') email: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.usersService.resolveResetPasswordPage(
      token,
      email,
    );

    if (result.valid) {
      return res.render('reset-password', { token: result.token });
    }

    flashToastError(
      req,
      'Invalid Reset Token',
      'Invalid or missing reset token. Please request a new link.',
    );
    return res.redirect(result.redirectUrl);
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
      flashToastError(
        req,
        'Failed to Reset Password',
        extractUserErrorMessage(error, 'Failed to reset password'),
      );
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
      const result = await this.usersService.requestVerificationEmail({
        userId: req.user?.id,
        token,
      });

      if (result.status === 'sent_by_user') {
        flashToast(
          req,
          'Verification Email Sent',
          'Verification email has been sent. Please check your inbox.',
        );
        return res.redirect('/users/send-verify-email');
      }

      if (result.status === 'sent_by_token') {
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
      flashToastError(
        req,
        'Failed to Send Verification Email',
        extractUserErrorMessage(error, 'Failed to send verification email'),
      );
      return res.redirect('/users/send-verify-email');
    }
  }

  @Post('resend-verification')
  @UseGuards(AuthenticatedGuard)
  async resendVerificationByUser(@Req() req: Request, @Res() res: Response) {
    try {
      if (!req.user?.id) {
        return res.redirect('/login');
      }

      await this.usersService.resendVerificationByUser(req.user.id);
      flashToast(
        req,
        'Verification Email Sent',
        'Verification email has been sent. Please check your inbox.',
      );
      return res.redirect('/users/send-verify-email');
    } catch (error: unknown) {
      flashToastError(
        req,
        'Failed to Send Verification Email',
        extractUserErrorMessage(error, 'Failed to send verification email'),
      );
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
      const result = await this.usersService.resolveVerifyEmailPage({
        token,
        userId: req.user?.id,
      });

      if (result.action === 'render') {
        return res.render('verify-email', result.data);
      }

      if (result.action === 'unauthenticated_redirect') {
        flashToastError(
          req,
          'Authentication Required',
          'Please login first to access the verification page.',
        );
      }

      return res.redirect(result.redirectUrl);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Verification Error',
        extractUserErrorMessage(error, 'Failed to load verification page.'),
      );
      return res.render('verify-email');
    }
  }

  @Get('verify-email')
  async verifyEmail(
    @Query('token') token: string,
    @Query('email') _email: string,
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
      flashToastError(
        req,
        'Verification Failed',
        extractUserErrorMessage(
          error,
          'Email verification failed or token has expired.',
        ),
      );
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
      ? resolveProfileRedirectUrl(req.user, 'profile')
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
      flashToastError(
        req,
        'Email Verification Failed',
        extractUserErrorMessage(
          error,
          'Email verification failed or token has expired.',
        ),
      );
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
  @ValidateImage(ADMIN_PROFILE_IMAGE_OPTIONS)
  async create(
    @Body() createUserDto: CreateUserDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.usersService.create(
        createUserDto,
        extractUploadedImageUrl(req.body),
      );
      flashToast(
        req,
        'User Created',
        'The new user account has been created and verification email sent.',
      );
      if (this.isAjaxOrJsonAccept(req)) {
        return res.json({ success: true, redirect: '/users' });
      }
      return res.redirect('/users');
    } catch (error: unknown) {
      const errorPayload = buildCreateUserErrorPayload(error);
      if (this.isAjaxOrJsonAccept(req)) {
        return res.status(HttpStatus.BAD_REQUEST).json(errorPayload);
      }
      flashToastError(req, 'Failed to Create User', errorPayload.message);
      return res.redirect('/users/formCreate');
    }
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile')
  async profile(@Res() res: Response, @Req() req: Request) {
    if (!req.user) {
      return res.redirect('/login');
    }
    const viewData = await this.usersService.getProfilePageData(req.user.id, {
      courseId: req.query.courseId,
      tab: req.query.tab,
    });
    if (!viewData) {
      return res.redirect('/login');
    }
    return res.render('user/user_profile/index', viewData);
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/fragment/dashboard')
  async dashboardFragment(@Req() req: Request, @Res() res: Response) {
    if (!req.user) return res.send('');
    const viewData = await this.usersService.getDashboardFragmentData(
      req.user.id,
    );
    return res.render('partials/user/sidebar_user_profile/dashboard/index', {
      ...viewData,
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
    const viewData = await this.usersService.getPasswordViewData(req.user);
    return res.render('partials/components/ui/profile/change_password/index', {
      ...viewData,
      isTab: true,
      layout: false,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/fragment/learning')
  async learningFragment(@Req() req: Request, @Res() res: Response) {
    if (!req.user) return res.send('');
    const viewData = await this.usersService.getLearningFragmentData(
      req.user.id,
    );
    const cookies = req.cookies as { lang?: string } | undefined;
    const lang = cookies?.lang || (res.locals?.lang as string) || 'en';

    return res.render('partials/user/sidebar_user_profile/my_learning/index', {
      user: req.user,
      ...viewData,
      lang,
      layout: false,
    });
  }

  @Roles('user', 'admin', 'super_admin')
  @Get('profile/fragment/portfolio')
  async portfolioFragment(@Req() req: Request, @Res() res: Response) {
    if (!req.user) return res.send('');
    const viewData = await this.usersService.getPortfolioFragmentData(
      req.user.id,
    );
    return res.render(
      'partials/user/sidebar_user_profile/profile_portfolio/index',
      {
        user: req.user,
        ...viewData,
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
    const viewData = await this.usersService.getPasswordViewData(req.user);
    return res.render('user/user_profile/password', {
      ...viewData,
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
    const response = await this.usersService.filterAdminUsers({
      search,
      role,
      status,
      page,
      limit,
    });
    return res.json(response);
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
    const profileRedirect = resolveProfileRedirectUrl(req.user, 'profile');
    const isJsonRequest = this.isJsonPayloadOrAccept(req);

    try {
      const result = await this.usersService.updateOwnAccount(
        req.user!.id,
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
    } catch (error: unknown) {
      if (error instanceof ForbiddenException) {
        if (isJsonRequest) {
          return res
            .status(HttpStatus.FORBIDDEN)
            .json({ message: error.message });
        }
        req.flash('error', error.message);
        return res.redirect(profileRedirect);
      }

      const msg = extractUserErrorMessage(error, 'Failed to update user');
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
  @ValidateImage(ADMIN_PROFILE_IMAGE_OPTIONS)
  async updateAdmin(
    @UploadedFile() profile: Express.Multer.File,
    @Param('userId') userId: string,
    @Res() res: Response,
    @Body() updateUserDto: UpdateUserDto,
    @Req() req: Request,
  ) {
    try {
      await this.usersService.updateByAdmin(userId, updateUserDto, {
        hasUploadedFile: Boolean(profile),
        uploadedProfileUrl: extractUploadedImageUrl(req.body),
      });
      flashToast(
        req,
        'User Updated',
        'The changes to this user account have been saved.',
      );
      res.redirect('/users');
    } catch (error: unknown) {
      req.flash(
        'error',
        extractUserErrorMessage(error, 'User failed to update'),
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
    const redirectUrl = resolveProfileRedirectUrl(req.user, 'password');

    try {
      await this.usersService.updateOwnPassword(
        req.user!.id,
        id,
        updatePasswordDto,
      );
      flashToast(
        req,
        'Password Updated',
        'Your password has been changed successfully.',
      );
      res.redirect(redirectUrl);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Password not changed',
        extractUserErrorMessage(error, 'Please try again in a moment.'),
      );
      res.redirect(redirectUrl);
    }
  }

  @Roles('user', 'admin', 'super_admin')
  @Patch('update/profile/:userId')
  @UseInterceptors(
    FileInterceptor('profile', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(SELF_PROFILE_IMAGE_OPTIONS)
  async updateProfile(
    @Param('userId') userId: string,
    @Res() res: Response,
    @Body() updateProfileDto: UpdateProfileDto,
    @UploadedFile() profile: Express.Multer.File,
    @Req() req: Request,
  ) {
    const redirectUrl = resolveProfileRedirectUrl(req.user, 'profile');

    try {
      await this.usersService.updateOwnProfilePhoto(
        req.user!.id,
        userId,
        updateProfileDto,
        {
          hasUploadedFile: Boolean(profile),
          uploadedProfileUrl: extractUploadedImageUrl(req.body),
        },
      );
      flashToast(
        req,
        'Profile Updated',
        'The changes to your profile have been saved.',
      );
      res.redirect(redirectUrl);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractUserErrorMessage(error, 'update profile failed'),
      );
      res.redirect(redirectUrl);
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
      await this.usersService.removeWithAssets(id);
      flashToast(
        req,
        'User Deleted',
        'The user account has been permanently removed',
      );
      return res.redirect('/users');
    } catch (error: unknown) {
      req.flash(
        'error',
        extractUserErrorMessage(error, 'Failed to delete user'),
      );
      return res.redirect('/users');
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
      const msg = extractUserErrorMessage(
        error,
        'Failed to resend verification email.',
      );
      return res.status(status).json({
        success: false,
        message: msg,
      });
    }
  }
}
