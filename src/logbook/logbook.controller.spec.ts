import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { CreateLogbookDto } from './dto/create-logbook.dto';
import { LogbookController } from './logbook.controller';
import { LogbookService } from './logbook.service';

jest.mock('src/common/utils/toast.util', () => ({
  flashToast: jest.fn(),
  flashToastError: jest.fn(),
}));

import { flashToast, flashToastError } from 'src/common/utils/toast.util';

describe('LogbookController', () => {
  let controller: LogbookController;
  let logbookService: {
    submitLogbook: jest.Mock;
    findLogBook: jest.Mock;
    logbookEnabledForCourse: jest.Mock;
    findOne: jest.Mock;
    findUsers: jest.Mock;
    updateWithDocumentation: jest.Mock;
    updateProcessStatus: jest.Mock;
    removeWithAssets: jest.Mock;
  };

  const createReq = (
    role: 'user' | 'admin' | 'super_admin' = 'user',
    body: Record<string, unknown> = {},
  ) =>
    ({
      user: { id: role === 'user' ? 'user-1' : 'admin-1', role },
      body,
      flash: jest.fn(),
    }) as unknown as Request;

  const createRes = () => {
    const res = { render: jest.fn(), redirect: jest.fn() };
    return res as unknown as Response & {
      render: jest.Mock;
      redirect: jest.Mock;
    };
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    logbookService = {
      submitLogbook: jest.fn(),
      findLogBook: jest.fn(),
      logbookEnabledForCourse: jest.fn(),
      findOne: jest.fn(),
      findUsers: jest.fn(),
      updateWithDocumentation: jest.fn(),
      updateProcessStatus: jest.fn(),
      removeWithAssets: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LogbookController],
      providers: [{ provide: LogbookService, useValue: logbookService }],
    })
      .overrideGuard(AuthenticatedGuard)
      .useValue({ canActivate: () => true })
      .overrideInterceptor(ValidateImageInterceptor)
      .useValue({
        intercept: (_context: unknown, next: { handle: () => unknown }) =>
          next.handle(),
      })
      .compile();

    controller = module.get<LogbookController>(LogbookController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    const dto = { activity: 'Belajar' } as CreateLogbookDto;

    it('redirects to profile when logbook is disabled', async () => {
      const req = createReq('user', { uploadedImageUrls: ['/a.png'] });
      const res = createRes();
      logbookService.submitLogbook.mockResolvedValue({
        status: 'disabled',
        redirectUrl: '/users/profile',
      });

      await controller.create('session-1', dto, res, req);

      expect(logbookService.submitLogbook).toHaveBeenCalledWith(
        'session-1',
        dto,
        req.user,
        req.body,
      );
      expect(flashToastError).toHaveBeenCalledWith(
        req,
        'Logbook is off for this program',
        'This program does not use logbooks.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/users/profile');
    });

    it('shows the participant toast on success', async () => {
      const req = createReq('user');
      const res = createRes();
      logbookService.submitLogbook.mockResolvedValue({
        status: 'created',
        audience: 'user',
        redirectUrl: '/program/myProgram/user-1?courseId=course-1',
      });

      await controller.create('session-1', dto, res, req);

      expect(flashToast).toHaveBeenCalledWith(
        req,
        'Logbook Created',
        'Your logbook has been submitted and is under review.',
      );
      expect(res.redirect).toHaveBeenCalledWith(
        '/program/myProgram/user-1?courseId=course-1',
      );
    });

    it('shows the admin toast on success', async () => {
      const req = createReq('admin');
      const res = createRes();
      logbookService.submitLogbook.mockResolvedValue({
        status: 'created',
        audience: 'admin',
        redirectUrl: '/session/session-1',
      });

      await controller.create('session-1', dto, res, req);

      expect(flashToast).toHaveBeenCalledWith(
        req,
        'Logbook Created',
        'The new logbook entry has been added to this session.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/session/session-1');
    });

    it('shows the error toast on failure', async () => {
      const req = createReq('admin');
      const res = createRes();
      logbookService.submitLogbook.mockResolvedValue({
        status: 'failed',
        audience: 'admin',
        message: 'duplicate',
        redirectUrl: '/session/session-1',
      });

      await controller.create('session-1', dto, res, req);

      expect(flashToastError).toHaveBeenCalledWith(
        req,
        'Logbook not saved',
        'duplicate',
      );
      expect(flashToast).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith('/session/session-1');
    });
  });

  it('renders the participant logbook list', async () => {
    const req = createReq('user');
    const res = createRes();
    const logbooks = [{ id: 'lb-1' }];
    logbookService.findLogBook.mockResolvedValue(logbooks);

    await controller.findLogBook(req, res, 'course-1');

    expect(logbookService.findLogBook).toHaveBeenCalledWith(
      'user-1',
      'course-1',
    );
    expect(res.render).toHaveBeenCalledWith('user/logbooks/index', {
      user: req.user,
      logbooks,
      logbook: logbooks,
      courseId: 'course-1',
      bareShell: true,
    });
  });

  describe('createLogbook (form)', () => {
    it('redirects back to myProgram when logbook is disabled', async () => {
      const req = createReq('user');
      const res = createRes();
      logbookService.logbookEnabledForCourse.mockResolvedValue(false);

      await controller.createLogbook('session-1', 'course-1', req, res);

      expect(flashToastError).toHaveBeenCalledWith(
        req,
        'Logbook is off for this program',
        'This program does not use logbooks.',
      );
      expect(res.redirect).toHaveBeenCalledWith(
        '/program/myProgram/user-1?courseId=course-1',
      );
      expect(res.render).not.toHaveBeenCalled();
    });

    it('renders the create form when enabled', async () => {
      const req = createReq('user');
      const res = createRes();
      logbookService.logbookEnabledForCourse.mockResolvedValue(true);

      await controller.createLogbook('session-1', 'course-1', req, res);

      expect(res.render).toHaveBeenCalledWith('user/logbooks/createLog', {
        user: req.user,
        sessionId: 'session-1',
        courseId: 'course-1',
        bareShell: true,
      });
    });
  });

  describe('formEdit', () => {
    it('renders the admin edit template for admins', async () => {
      const req = createReq('super_admin');
      const res = createRes();
      const logbook = { id: 'lb-1' };
      logbookService.findOne.mockResolvedValue(logbook);

      await controller.formEdit('lb-1', req, res);

      expect(res.render).toHaveBeenCalledWith('admin/logbooks/edit', {
        user: req.user,
        logbook,
      });
    });

    it('renders the participant edit template for users', async () => {
      const req = createReq('user');
      const res = createRes();
      const logbook = { id: 'lb-1' };
      logbookService.findOne.mockResolvedValue(logbook);

      await controller.formEdit('lb-1', req, res);

      expect(res.render).toHaveBeenCalledWith('user/logbooks/edit', {
        user: req.user,
        logbook,
        bareShell: true,
      });
    });
  });

  it('renders logbook detail', async () => {
    const req = createReq('user');
    const res = createRes();
    const logbook = { id: 'lb-1' };
    logbookService.findOne.mockResolvedValue(logbook);

    await controller.findOne('lb-1', req, res);

    expect(res.render).toHaveBeenCalledWith('user/logbooks/detail', {
      user: req.user,
      logbook,
      bareShell: true,
    });
  });

  it('renders the admin create form with attendees', async () => {
    const req = createReq('admin');
    const res = createRes();
    const users = [{ id: 'u-1' }];
    logbookService.findUsers.mockResolvedValue(users);

    await controller.createLogbookUser('session-1', req, res);

    expect(res.render).toHaveBeenCalledWith('admin/logbooks/create', {
      user: req.user,
      sessionId: 'session-1',
      users,
    });
  });

  describe('update', () => {
    it('passes upload info to the service and redirects with success toast', async () => {
      const req = createReq('user', { uploadedImageUrls: ['/new.png'] });
      const res = createRes();
      const file = { size: 10 } as Express.Multer.File;
      logbookService.updateWithDocumentation.mockResolvedValue({
        status: 'updated',
        redirectUrl: '/program/myProgram/user-1?courseId=course-1',
      });

      await controller.update(file, 'lb-1', {}, req, res);

      expect(logbookService.updateWithDocumentation).toHaveBeenCalledWith(
        'lb-1',
        {},
        req.user,
        {
          hasNewDocumentation: true,
          uploadBody: { uploadedImageUrls: ['/new.png'] },
          uploadedFilePath: undefined,
        },
      );
      expect(flashToast).toHaveBeenCalledWith(
        req,
        'Changes Saved',
        'The logbook has been updated.',
      );
      expect(res.redirect).toHaveBeenCalledWith(
        '/program/myProgram/user-1?courseId=course-1',
      );
    });

    it('flags missing documentation and shows error toast on failure', async () => {
      const req = createReq('admin');
      const res = createRes();
      logbookService.updateWithDocumentation.mockResolvedValue({
        status: 'failed',
        message: 'Please try again in a moment.',
        redirectUrl: '/session/session-1',
      });

      await controller.update(
        undefined as unknown as Express.Multer.File,
        'lb-1',
        {},
        req,
        res,
      );

      expect(logbookService.updateWithDocumentation).toHaveBeenCalledWith(
        'lb-1',
        {},
        req.user,
        expect.objectContaining({ hasNewDocumentation: false }),
      );
      expect(flashToastError).toHaveBeenCalledWith(
        req,
        'Logbook not saved',
        'Please try again in a moment.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/session/session-1');
    });
  });

  describe('updateProses', () => {
    it('shows locked toast', async () => {
      const req = createReq('admin');
      const res = createRes();
      logbookService.updateProcessStatus.mockResolvedValue({
        status: 'locked',
        redirectUrl: '/session/session-1',
      });

      await controller.updateProses({}, 'lb-1', 'approved', req, res);

      expect(flashToastError).toHaveBeenCalledWith(
        req,
        'Status Locked',
        'Logbook status cannot be changed once approved or rejected.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/session/session-1');
    });

    it('shows success toast', async () => {
      const req = createReq('admin');
      const res = createRes();
      logbookService.updateProcessStatus.mockResolvedValue({
        status: 'updated',
        redirectUrl: '/session/session-1',
      });

      await controller.updateProses({}, 'lb-1', 'approved', req, res);

      expect(logbookService.updateProcessStatus).toHaveBeenCalledWith(
        'lb-1',
        {},
        'approved',
      );
      expect(flashToast).toHaveBeenCalledWith(
        req,
        'Status Updated',
        'The logbook status has been updated.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/session/session-1');
    });

    it('uses req.flash on failure', async () => {
      const req = createReq('admin');
      const flash = jest.fn();
      (req as unknown as { flash: jest.Mock }).flash = flash;
      const res = createRes();
      logbookService.updateProcessStatus.mockResolvedValue({
        status: 'failed',
        message: 'logbooks failed to update proses',
        redirectUrl: '/session/session-1',
      });

      await controller.updateProses({}, 'lb-1', 'approved', req, res);

      expect(flash).toHaveBeenCalledWith(
        'error',
        'logbooks failed to update proses',
      );
      expect(res.redirect).toHaveBeenCalledWith('/session/session-1');
    });
  });

  describe('remove', () => {
    it('deletes and redirects with success toast', async () => {
      const req = createReq('admin');
      const res = createRes();
      logbookService.removeWithAssets.mockResolvedValue(undefined);

      await controller.remove('lb-1', 'session-1', req, res);

      expect(logbookService.removeWithAssets).toHaveBeenCalledWith('lb-1');
      expect(flashToast).toHaveBeenCalledWith(
        req,
        'Logbook Deleted',
        'The logbook has been permanently removed.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/session/session-1');
    });

    it('shows error toast when deletion is blocked', async () => {
      const req = createReq('admin');
      const res = createRes();
      logbookService.removeWithAssets.mockRejectedValue(new Error('blocked'));

      await controller.remove('lb-1', 'session-1', req, res);

      expect(flashToastError).toHaveBeenCalledWith(
        req,
        'Cannot Delete Logbook',
        'blocked',
      );
      expect(res.redirect).toHaveBeenCalledWith('/session/session-1');
    });
  });
});
