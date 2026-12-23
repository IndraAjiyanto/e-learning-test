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
import { extractAuthErrorMessage } from './mappers/auth.mapper';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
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
  constructor(private readonly authService: AuthService) {}

  @DenyRoles('super_admin', 'admin')
  @Get('login')
  getLogin(@Res() res: Response, @Req() req: Request) {
    const redirectUrl = this.authService.resolveAuthenticatedRedirect(req.user);
    if (redirectUrl) {
      return res.redirect(redirectUrl);
    }
    res.render('login');
  }

  @Get('register/:id')
  async registerCourse(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.authService.resolveCourseRegistrationPage(
      id,
      req.user,
    );
    if (result.view === 'login') {
      return res.render('login');
    }
    return res.render(result.view, result.data);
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
      const { redirectUrl } =
        await this.authService.registerAccountWithRedirect(createUserDto);
      flashToast(
        req,
        'Registration Successful',
        'Verification email has been sent. Please check your inbox.',
      );
      res.redirect(redirectUrl);
    } catch (error: unknown) {
      flashToastError(
        req,
        'Registration Failed',
        extractAuthErrorMessage(error, 'Registration failed'),
      );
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
      const outcome = await this.authService.authenticateWithPassword(body);

      passportReq.login(outcome.user, (err: unknown) => {
        if (err) {
          const failureMessage =
            outcome.status === 'unverified'
              ? 'Email not verified'
              : 'Login failed';
          flashToastError(req, 'Login Failed', failureMessage);
          return res.redirect('/login');
        }

        if (outcome.status === 'verified') {
          if (req.session?.cookie) {
            req.session.cookie.maxAge = outcome.sessionMaxAgeMs;
          }
          void this.authService.markUserActive(outcome.user.id, req.sessionID);

          if (outcome.mustChangePassword) {
            flashToastWarning(
              req,
              'Security Alert',
              'Please change your temporary password in your profile settings for security.',
            );
          }
        }

        return res.redirect(outcome.redirectUrl);
      });
    } catch (error: unknown) {
      flashToastError(
        req,
        'Login Failed',
        extractAuthErrorMessage(error, 'Email or password is incorrect'),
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
    const redirectUrl = this.authService.resolveAuthenticatedRedirect(req.user);
    if (redirectUrl) {
      return res.redirect(redirectUrl);
    }

    if (!this.authService.isGoogleLoginAvailable()) {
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
    if (!this.authService.isGoogleLoginAvailable()) {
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
        const outcome = this.authService.resolveGoogleCallback(err, user, info);
        if (outcome.status === 'error') {
          flashToastError(req, 'Login Failed', outcome.message);
          return res.redirect('/login');
        }

        passportReq.login(outcome.user, (loginErr: unknown) => {
          if (loginErr) {
            flashToastError(req, 'Login Failed', 'Login failed');
            return res.redirect('/login');
          }

          if (req.session?.cookie) {
            req.session.cookie.maxAge = outcome.sessionMaxAgeMs;
          }
          void this.authService.markUserActive(outcome.user.id, req.sessionID);

          return res.redirect(outcome.redirectUrl);
        });
      },
    ) as (req: Request, res: Response, next: NextFunction) => void;

    return authenticate(req, res, next);
  }

  @Get('logout')
  async logout(@Req() req: Request, @Res() res: Response) {
    const passportReq = req as PassportRequest;
    await this.authService.markUserInactive(req.user?.id);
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
    const response = this.authService.getPingResponse(req.user);
    return res.status(response.statusCode).json(response.body);
  }
}
