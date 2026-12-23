jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_5_MINUTES: '*/5 * * * *' },
}));

import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User } from 'src/entities/user.entity';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    resolveAuthenticatedRedirect: jest.Mock;
    resolveCourseRegistrationPage: jest.Mock;
    registerAccountWithRedirect: jest.Mock;
    authenticateWithPassword: jest.Mock;
    isGoogleLoginAvailable: jest.Mock;
    resolveGoogleCallback: jest.Mock;
    markUserActive: jest.Mock;
    markUserInactive: jest.Mock;
    getPingResponse: jest.Mock;
  };

  const createRes = () => {
    const res = {
      render: jest.fn(),
      redirect: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      send: jest.fn(),
      clearCookie: jest.fn(),
    };
    return res as unknown as Response & {
      render: jest.Mock;
      redirect: jest.Mock;
      status: jest.Mock;
      json: jest.Mock;
      send: jest.Mock;
      clearCookie: jest.Mock;
    };
  };

  const createReq = (overrides: Record<string, unknown> = {}) =>
    ({
      flash: jest.fn(),
      sessionID: 'sess-1',
      session: {
        cookie: { maxAge: 0 },
        destroy: jest.fn((cb: () => void) => cb()),
      },
      login: jest.fn((_user: unknown, cb: (err?: unknown) => void) => cb()),
      logout: jest.fn((cb: (err?: unknown) => void) => cb()),
      ...overrides,
    }) as unknown as Request & {
      flash: jest.Mock;
      login: jest.Mock;
      logout: jest.Mock;
      session: { cookie: { maxAge: number }; destroy: jest.Mock };
    };

  beforeEach(async () => {
    authService = {
      resolveAuthenticatedRedirect: jest.fn().mockReturnValue(null),
      resolveCourseRegistrationPage: jest.fn(),
      registerAccountWithRedirect: jest.fn(),
      authenticateWithPassword: jest.fn(),
      isGoogleLoginAvailable: jest.fn().mockReturnValue(false),
      resolveGoogleCallback: jest.fn(),
      markUserActive: jest.fn().mockResolvedValue(undefined),
      markUserInactive: jest.fn().mockResolvedValue(undefined),
      getPingResponse: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('redirects verified user away from login page', () => {
    const req = createReq({
      user: { id: 'u1', role: 'user', isVerified: true },
    });
    const res = createRes();
    authService.resolveAuthenticatedRedirect.mockReturnValue('/users/profile');

    controller.getLogin(res, req);

    expect(res.redirect).toHaveBeenCalledWith('/users/profile');
    expect(res.render).not.toHaveBeenCalled();
  });

  it('renders login page for unauthenticated user', () => {
    const req = createReq();
    const res = createRes();

    controller.getLogin(res, req);

    expect(res.render).toHaveBeenCalledWith('login');
  });

  it('handles verified password login with security warning', async () => {
    const user = { id: 'u1', role: 'user', isVerified: true } as User;
    const req = createReq();
    const res = createRes();
    authService.authenticateWithPassword.mockResolvedValue({
      status: 'verified',
      user,
      sessionMaxAgeMs: 3600000,
      mustChangePassword: true,
      redirectUrl: '/users/profile?tab=password',
    });

    await controller.login({ email: 'a@b.com', password: 'pw' }, req, res);

    expect(req.login).toHaveBeenCalledWith(user, expect.any(Function));
    expect(req.session.cookie.maxAge).toBe(3600000);
    expect(authService.markUserActive).toHaveBeenCalledWith('u1', 'sess-1');
    expect(req.flash).toHaveBeenCalledWith(
      'toastWarning',
      JSON.stringify({
        title: 'Security Alert',
        description:
          'Please change your temporary password in your profile settings for security.',
      }),
    );
    expect(res.redirect).toHaveBeenCalledWith('/users/profile?tab=password');
  });

  it('handles unverified password login by redirecting to verification page', async () => {
    const user = { id: 'u1', role: 'user', isVerified: false } as User;
    const req = createReq();
    const res = createRes();
    authService.authenticateWithPassword.mockResolvedValue({
      status: 'unverified',
      user,
      redirectUrl: '/users/send-verify-email',
    });

    await controller.login({ email: 'a@b.com', password: 'pw' }, req, res);

    expect(authService.markUserActive).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith('/users/send-verify-email');
  });

  it('returns ping response from service', () => {
    const req = createReq({ user: { id: 'u1' } });
    const res = createRes();
    authService.getPingResponse.mockReturnValue({
      statusCode: 200,
      body: { status: 'ok', authenticated: true, userId: 'u1' },
    });

    controller.ping(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      authenticated: true,
      userId: 'u1',
    });
  });

  it('marks user inactive and clears cookie on logout', async () => {
    const req = createReq({ user: { id: 'u1' } });
    const res = createRes();

    await controller.logout(req, res);

    expect(authService.markUserInactive).toHaveBeenCalledWith('u1');
    expect(req.session.destroy).toHaveBeenCalled();
    expect(res.clearCookie).toHaveBeenCalledWith('connect.sid');
    expect(res.redirect).toHaveBeenCalledWith('/login');
  });
});
