import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { UploadService } from 'src/common/upload/upload.service';
import { CreateRegistrationsDto } from './dto/create-registrations.dto';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';

describe('RegistrationsController', () => {
  let controller: RegistrationsController;
  let registrationsService: {
    submitRegistration: jest.Mock;
    findAll: jest.Mock;
    updateProcessStatus: jest.Mock;
  };

  const createMockRes = () => {
    const res = {
      status: jest.fn(),
      json: jest.fn(),
      redirect: jest.fn(),
    };
    res.status.mockReturnValue(res);
    return res as unknown as Response & {
      status: jest.Mock;
      json: jest.Mock;
      redirect: jest.Mock;
    };
  };

  const createMockReq = (overrides?: Partial<Request>) =>
    ({
      xhr: false,
      headers: {},
      body: {},
      flash: jest.fn(),
      ...overrides,
    }) as unknown as Request & { flash: jest.Mock };

  beforeEach(async () => {
    registrationsService = {
      submitRegistration: jest.fn(),
      findAll: jest.fn(),
      updateProcessStatus: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RegistrationsController],
      providers: [
        {
          provide: RegistrationsService,
          useValue: registrationsService,
        },
        {
          provide: UploadService,
          useValue: {
            uploadImage: jest.fn(),
            deleteFile: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<RegistrationsController>(RegistrationsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    const dto = {} as CreateRegistrationsDto;

    it('returns 400 JSON on invalid_phone when request wants JSON', async () => {
      registrationsService.submitRegistration.mockResolvedValue({
        status: 'invalid_phone',
        message: 'Nomor WhatsApp tidak valid',
      });
      const res = createMockRes();
      const req = createMockReq({
        headers: { accept: 'application/json' },
      });

      await controller.create('u-1', 'c-1', dto, res, req);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        message: 'Nomor WhatsApp tidak valid',
      });
    });

    it('flashes error and redirects back on invalid_phone for HTML request', async () => {
      registrationsService.submitRegistration.mockResolvedValue({
        status: 'invalid_phone',
        message: 'Nomor WhatsApp tidak valid',
      });
      const res = createMockRes();
      const req = createMockReq();

      await controller.create('u-1', 'c-1', dto, res, req);

      expect(req.flash).toHaveBeenCalledWith(
        'error',
        'Nomor WhatsApp tidak valid',
      );
      expect(res.redirect).toHaveBeenCalledWith('back');
    });

    it('handles already_registered for both JSON and HTML', async () => {
      registrationsService.submitRegistration.mockResolvedValue({
        status: 'already_registered',
        jsonMessage: 'You have already registered for this program',
        flashMessage: 'you have already registered for this program',
        redirectUrl: '/users/profile?tab=history-payment#pendaftaran',
      });

      const resJson = createMockRes();
      const reqJson = createMockReq({ xhr: true });
      await controller.create('u-1', 'c-1', dto, resJson, reqJson);
      expect(resJson.status).toHaveBeenCalledWith(400);
      expect(resJson.json).toHaveBeenCalledWith({
        success: false,
        message: 'You have already registered for this program',
      });

      const resHtml = createMockRes();
      const reqHtml = createMockReq();
      await controller.create('u-1', 'c-1', dto, resHtml, reqHtml);
      expect(reqHtml.flash).toHaveBeenCalledWith(
        'info',
        'you have already registered for this program',
      );
      expect(resHtml.redirect).toHaveBeenCalledWith(
        '/users/profile?tab=history-payment#pendaftaran',
      );
    });

    it('handles not_found for both JSON and HTML', async () => {
      registrationsService.submitRegistration.mockResolvedValue({
        status: 'not_found',
        jsonMessage: 'Registration failed. User or course not found.',
        flashMessage: 'Registration failed',
        redirectUrl: '/users/profile?tab=history-payment#pendaftaran',
      });

      const resJson = createMockRes();
      const reqJson = createMockReq({
        headers: { 'x-requested-with': 'XMLHttpRequest' },
      });
      await controller.create('u-1', 'c-1', dto, resJson, reqJson);
      expect(resJson.status).toHaveBeenCalledWith(400);
      expect(resJson.json).toHaveBeenCalledWith({
        success: false,
        message: 'Registration failed. User or course not found.',
      });

      const resHtml = createMockRes();
      const reqHtml = createMockReq();
      await controller.create('u-1', 'c-1', dto, resHtml, reqHtml);
      expect(reqHtml.flash).toHaveBeenCalledWith(
        'error',
        'Registration failed',
      );
      expect(resHtml.redirect).toHaveBeenCalledWith(
        '/users/profile?tab=history-payment#pendaftaran',
      );
    });

    it('handles ok for both JSON and HTML', async () => {
      registrationsService.submitRegistration.mockResolvedValue({
        status: 'ok',
        message:
          'Registration successful! You are now enrolled in the program.',
        redirectUrl: '/users/profile?tab=dashboard',
      });

      const resJson = createMockRes();
      const reqJson = createMockReq({ xhr: true });
      await controller.create('u-1', 'c-1', dto, resJson, reqJson);
      expect(resJson.status).toHaveBeenCalledWith(200);
      expect(resJson.json).toHaveBeenCalledWith({
        success: true,
        message:
          'Registration successful! You are now enrolled in the program.',
        redirectUrl: '/users/profile?tab=dashboard',
      });

      const resHtml = createMockRes();
      const reqHtml = createMockReq();
      await controller.create('u-1', 'c-1', dto, resHtml, reqHtml);
      expect(reqHtml.flash).toHaveBeenCalledWith(
        'success',
        'Registration successful! You are now enrolled in the program.',
      );
      expect(resHtml.redirect).toHaveBeenCalledWith(
        '/users/profile?tab=dashboard',
      );
    });

    it('handles error for both JSON and HTML', async () => {
      registrationsService.submitRegistration.mockResolvedValue({
        status: 'error',
        message: 'Kuota penuh',
        redirectUrl: '/users/profile?tab=history-payment#pendaftaran',
      });

      const resJson = createMockRes();
      const reqJson = createMockReq({ xhr: true });
      await controller.create('u-1', 'c-1', dto, resJson, reqJson);
      expect(resJson.status).toHaveBeenCalledWith(400);
      expect(resJson.json).toHaveBeenCalledWith({
        success: false,
        message: 'Kuota penuh',
      });

      const resHtml = createMockRes();
      const reqHtml = createMockReq();
      await controller.create('u-1', 'c-1', dto, resHtml, reqHtml);
      expect(reqHtml.flash).toHaveBeenCalledWith('error', 'Kuota penuh');
      expect(resHtml.redirect).toHaveBeenCalledWith(
        '/users/profile?tab=history-payment#pendaftaran',
      );
    });
  });

  describe('findAll', () => {
    it('delegates directly to registrationsService.findAll', async () => {
      registrationsService.findAll.mockResolvedValue([{ id: 'r-1' }]);
      await expect(controller.findAll()).resolves.toEqual([{ id: 'r-1' }]);
    });
  });

  describe('update', () => {
    it('handles not_found for JSON (404) and HTML (redirect)', async () => {
      registrationsService.updateProcessStatus.mockResolvedValue({
        status: 'not_found',
        message: 'Registration not found',
        redirectUrl: '/program',
      });

      const resJson = createMockRes();
      const reqJson = createMockReq({
        headers: { 'content-type': 'application/json' },
      });
      await controller.update('r-1', 'approved', {}, resJson, reqJson);
      expect(resJson.status).toHaveBeenCalledWith(404);
      expect(resJson.json).toHaveBeenCalledWith({
        success: false,
        message: 'Registration not found',
      });

      const resHtml = createMockRes();
      const reqHtml = createMockReq();
      await controller.update('r-1', 'approved', {}, resHtml, reqHtml);
      expect(resHtml.redirect).toHaveBeenCalledWith('/program');
    });

    it('handles quota_full and error for JSON (400) and HTML (flash + redirect)', async () => {
      registrationsService.updateProcessStatus.mockResolvedValue({
        status: 'quota_full',
        message: 'Quota full',
        redirectUrl: '/program/detail/program/admin/c-1',
      });

      const resJson = createMockRes();
      const reqJson = createMockReq({ xhr: true });
      await controller.update('r-1', 'approved', {}, resJson, reqJson);
      expect(resJson.status).toHaveBeenCalledWith(400);
      expect(resJson.json).toHaveBeenCalledWith({
        success: false,
        message: 'Quota full',
      });

      const resHtml = createMockRes();
      const reqHtml = createMockReq();
      await controller.update('r-1', 'approved', {}, resHtml, reqHtml);
      expect(reqHtml.flash).toHaveBeenCalledWith('error', 'Quota full');
      expect(resHtml.redirect).toHaveBeenCalledWith(
        '/program/detail/program/admin/c-1',
      );
    });

    it('handles ok by flashing success and responding JSON or redirecting', async () => {
      registrationsService.updateProcessStatus.mockResolvedValue({
        status: 'ok',
        message: 'Process successfully changed to approved',
        redirectUrl: '/program/detail/program/admin/c-1',
      });

      const resJson = createMockRes();
      const reqJson = createMockReq({ xhr: true });
      await controller.update('r-1', 'approved', {}, resJson, reqJson);
      expect(reqJson.flash).toHaveBeenCalledWith(
        'success',
        'Process successfully changed to approved',
      );
      expect(resJson.status).toHaveBeenCalledWith(200);
      expect(resJson.json).toHaveBeenCalledWith({
        success: true,
        message: 'Process successfully changed to approved',
      });

      const resHtml = createMockRes();
      const reqHtml = createMockReq();
      await controller.update('r-1', 'approved', {}, resHtml, reqHtml);
      expect(reqHtml.flash).toHaveBeenCalledWith(
        'success',
        'Process successfully changed to approved',
      );
      expect(resHtml.redirect).toHaveBeenCalledWith(
        '/program/detail/program/admin/c-1',
      );
    });

    it('does nothing on ignored status', async () => {
      registrationsService.updateProcessStatus.mockResolvedValue({
        status: 'ignored',
      });
      const res = createMockRes();
      const req = createMockReq();
      await controller.update('r-1', 'unknown', {}, res, req);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });
  });
});
