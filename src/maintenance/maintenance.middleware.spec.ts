import { NextFunction, Request, Response } from 'express';
import { MaintenanceMiddleware } from './maintenance.middleware';
import {
  MaintenanceNoticeView,
  MaintenanceService,
} from './maintenance.service';

describe('MaintenanceMiddleware', () => {
  let middleware: MaintenanceMiddleware;
  let maintenanceService: jest.Mocked<
    Pick<MaintenanceService, 'getActiveNotice'>
  >;
  const sampleNotice: MaintenanceNoticeView = {
    id: 'm-1',
    isActive: true,
    title: 'Pemberitahuan Jadwal Maintenance',
    message: 'Sistem akan menjalani pemeliharaan sesuai jadwal.',
    startTimeIso: '2026-12-11T15:00:00.000Z',
    endTimeIso: '2026-12-11T16:00:00.000Z',
    formattedDate: 'Jumat, 11 Des 2026',
    formattedTime: '22:00 - 23:00 WIB',
    formattedRange: '11 Des 2026, 22:00 - 23:00 WIB',
    updatedAtIso: '2026-12-11T10:00:00.000Z',
  };

  beforeEach(() => {
    maintenanceService = {
      getActiveNotice: jest.fn().mockResolvedValue(sampleNotice),
    };
    middleware = new MaintenanceMiddleware(
      maintenanceService as unknown as MaintenanceService,
    );
  });

  const makeReq = (path: string, role?: string) =>
    ({
      path,
      user: role ? { role } : undefined,
    }) as unknown as Request;

  const makeRes = () => ({ locals: {} }) as Response;

  it('sets maintenanceBanner for unauthenticated visitors (guests)', async () => {
    const res = makeRes();
    const next: NextFunction = jest.fn();

    await middleware.use(makeReq('/dashboard'), res, next);

    expect(res.locals.maintenanceBanner).toEqual(sampleNotice);
    expect(next).toHaveBeenCalled();
  });

  it('sets maintenanceBanner for user and admin roles', async () => {
    for (const role of ['user', 'admin']) {
      const res = makeRes();
      const next: NextFunction = jest.fn();

      await middleware.use(makeReq('/program', role), res, next);

      expect(res.locals.maintenanceBanner).toEqual(sampleNotice);
      expect(next).toHaveBeenCalled();
    }
  });

  it('does not set maintenanceBanner for super_admin', async () => {
    const res = makeRes();
    const next: NextFunction = jest.fn();

    await middleware.use(makeReq('/maintenance', 'super_admin'), res, next);

    expect(res.locals.maintenanceBanner).toBeUndefined();
    expect(maintenanceService.getActiveNotice).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it('passes lang cookie to getActiveNotice', async () => {
    const res = makeRes();
    const next: NextFunction = jest.fn();
    const req = {
      path: '/program',
      cookies: { lang: 'ja' },
    } as unknown as Request;

    await middleware.use(req, res, next);

    expect(maintenanceService.getActiveNotice).toHaveBeenCalledWith('ja');
    expect(res.locals.maintenanceBanner).toEqual(sampleNotice);
    expect(next).toHaveBeenCalled();
  });

  it('skips static asset and api paths', async () => {
    const res = makeRes();
    const next: NextFunction = jest.fn();

    await middleware.use(makeReq('/public/css/style.css'), res, next);

    expect(res.locals.maintenanceBanner).toBeUndefined();
    expect(maintenanceService.getActiveNotice).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });
});
