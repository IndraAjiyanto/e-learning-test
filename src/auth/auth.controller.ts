type PassportRequest = Request & {
  login: (user: unknown, done: (err: unknown) => void) => void;
  logout: (done: (err: unknown) => void) => void;
};
import {
  Controller,
  Get,
  Post,
  Res,
  Req,
  Next,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import passport from 'passport';
import { AuthService } from './auth.service';
import { isGoogleLoginConfigured } from './google.strategy';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { UserActivityService } from 'src/user_activity/user-activity.service';
import {
  flashToast,
  flashToastError,
  flashToastWarning,
} from 'src/common/utils/toast.util';
import { DenyRoles } from 'src/common/decorators/deny-roles.decorator';
import { RateLimit } from 'src/common/decorators/rate-limit.decorator';
import { RateLimiterGuard } from 'src/common/guards/rate-limiter.guard';

@Controller()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userActivityService: UserActivityService,
  ) {}
  @DenyRoles('super_admin', 'admin')
  @Get('login')
  getLogin(@Res() res: Response, @Req() req: Request) {
    if (req.user && req.user.isVerified) {
      if (req.user.role === 'user') {
        return res.redirect('/users/profile');
      } else if (req.user.role === 'super_admin') {
        return res.redirect('/information');
      } else if (req.user.role === 'admin') {
        return res.redirect('/program');
      }
      return res.redirect('/dashboard');
    }
    res.render('login');
  }

  @Get('register/:id')
  async registerCourse(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const course = await this.authService.findCourse(id);
    if (!req.user) {
      res.render('login');
    } else {
      res.render('user/mycourse', { user: req.user, course });
    }
  }

  @DenyRoles('super_admin', 'admin')
  @Get('register')
  regis(@Res() res: Response) {
    res.render('regis');
  }

  @Post('register')
  @UseGuards(RateLimiterGuard)
  @RateLimit({
    limit: 5,
    ttlSeconds: 60,
    message:
      'Terlalu banyak permintaan pendaftaran. Silakan tunggu 1 menit sebelum mencoba kembali.',
  })
  async createAcount(
    @Body() createUserDto: CreateUserDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      const user = await this.authService.createAcount(createUserDto);
      flashToast(
        req,
        'Registration Successful',
        'Verification email has been sent. Please check your inbox.',
      );
      res.redirect('/users/send-verify-email?token=' + user.verificationToken);
    } catch (error: unknown) {
      const err = error as Error;
      flashToastError(
        req,
        'Registration Failed',
        err.message || 'Registration failed',
      );
      // res.redirect('/login');
      res.redirect('/register');
    }
  }

  @Post('login')
  @UseGuards(RateLimiterGuard)
  @RateLimit({
    limit: 5,
    ttlSeconds: 60,
    message:
      'Terlalu banyak percobaan login. Silakan tunggu 1 menit sebelum mencoba kembali.',
  })
  async login(
    @Body() body: Record<string, unknown>,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const passportReq = req as PassportRequest;
    try {
      const email = typeof body.email === 'string' ? body.email : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const user = await this.authService.validateUser(email, password);

      if (user!.isVerified === false) {
        passportReq.login(user, (err: unknown) => {
          if (err) {
            flashToastError(req, 'Login Failed', 'Email not verified');
            return res.redirect('/login');
          }
          return res.redirect('/users/send-verify-email');
        });
      } else {
        passportReq.login(user, (err: unknown) => {
          if (err) {
            flashToastError(req, 'Login Failed', 'Login failed');
            return res.redirect('/login');
          }
          if (req.session?.cookie) {
            const isAdmin =
              user!.role === 'super_admin' || user!.role === 'admin';
            req.session.cookie.maxAge = isAdmin ? 7200000 : 3600000;
          }
          this.userActivityService
            .markActive(user!.id, req.sessionID)
            .catch(() => undefined);

          if (user!.resetPasswordToken === 'MUST_CHANGE_PASSWORD') {
            flashToastWarning(
              req,
              'Security Alert',
              'Please change your temporary password in your profile settings for security.',
            );
            if (user!.role === 'user') {
              return res.redirect('/users/profile?tab=password');
            }
          }

          if (user!.role === 'user') {
            return res.redirect('/users/profile');
          } else if (user!.role === 'super_admin') {
            return res.redirect('/information');
          } else if (user!.role === 'admin') {
            return res.redirect('/program');
          }
          return res.redirect('/dashboard');
        });
      }
    } catch (error: unknown) {
      const err = error as Error;
      flashToastError(
        req,
        'Login Failed',
        err.message || 'Email or password is incorrect',
      );
      return res.redirect('/login');
    }
  }

  @DenyRoles('super_admin', 'admin')
  @Get('auth/google')
  @UseGuards(RateLimiterGuard)
  @RateLimit({
    limit: 10,
    ttlSeconds: 60,
    message:
      'Terlalu banyak percobaan login Google. Silakan tunggu 1 menit sebelum mencoba kembali.',
  })
  googleLogin(
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction,
  ) {
    if (req.user && req.user.isVerified) {
      if (req.user.role === 'user') {
        return res.redirect('/users/profile');
      } else if (req.user.role === 'super_admin') {
        return res.redirect('/information');
      } else if (req.user.role === 'admin') {
        return res.redirect('/program');
      }
      return res.redirect('/dashboard');
    }

    if (!isGoogleLoginConfigured()) {
      flashToastError(
        req,
        'Login Failed',
        'Google login is not configured yet.',
      );
      return res.redirect('/login');
    }

    const authenticate = passport.authenticate('google', {
      scope: ['email', 'profile'],
      prompt: 'select_account',
    } as passport.AuthenticateOptions) as (
      req: Request,
      res: Response,
      next: NextFunction,
    ) => void;

    return authenticate(req, res, next);
  }

  @Get('auth/google/callback')
  @UseGuards(RateLimiterGuard)
  @RateLimit({
    limit: 10,
    ttlSeconds: 60,
    message:
      'Terlalu banyak percobaan login Google. Silakan tunggu 1 menit sebelum mencoba kembali.',
  })
  googleLoginCallback(
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction,
  ) {
    if (!isGoogleLoginConfigured()) {
      flashToastError(
        req,
        'Login Failed',
        'Google login is not configured yet.',
      );
      return res.redirect('/login');
    }

    const passportReq = req as PassportRequest;
    const authenticate = passport.authenticate(
      'google',
      (
        err: unknown,
        user: Express.UserPayload | false | null,
        info?: { message?: string },
      ) => {
        if (err || !user) {
          const message =
            err instanceof Error
              ? err.message
              : info?.message || 'Google login was cancelled or failed.';
          flashToastError(req, 'Login Failed', message);
          return res.redirect('/login');
        }

        if (user.role !== 'user') {
          flashToastError(
            req,
            'Login Failed',
            'Google login is only available for student accounts. Please sign in with your email and password.',
          );
          return res.redirect('/login');
        }

        passportReq.login(user, (loginErr: unknown) => {
          if (loginErr) {
            flashToastError(req, 'Login Failed', 'Login failed');
            return res.redirect('/login');
          }

          if (req.session?.cookie) {
            req.session.cookie.maxAge = 3600000;
          }
          this.userActivityService
            .markActive(user.id, req.sessionID)
            .catch(() => undefined);

          return res.redirect('/users/profile');
        });
      },
    ) as (req: Request, res: Response, next: NextFunction) => void;

    return authenticate(req, res, next);
  }

  @Get('logout')
  async logout(@Req() req: Request, @Res() res: Response) {
    const passportReq = req as PassportRequest;
    const userId = req.user?.id;
    if (userId) {
      await this.userActivityService
        .markInactive(userId)
        .catch(() => undefined);
    }
    passportReq.logout((err: unknown) => {
      if (err) {
        return res.status(500).send({
          message: 'Logout failed',
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }

      req.session.destroy(() => {
        res.clearCookie('connect.sid');
        res.redirect('/login');
      });
    });
  }

  @Get('session-expired')
  sessionExpired(@Res() res: Response) {
    res.redirect('/login');
  }

  @Get('auth/ping')
  ping(@Req() req: Request, @Res() res: Response) {
    if (req.user) {
      return res.status(200).json({
        status: 'ok',
        authenticated: true,
        userId: req.user.id,
      });
    }
    return res.status(401).json({
      status: 'unauthenticated',
      authenticated: false,
    });
  }
}
