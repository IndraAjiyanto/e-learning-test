import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import * as toastUtil from 'src/common/utils/toast.util';
import { VoucherController } from './voucher.controller';
import { VoucherService } from './voucher.service';

describe('VoucherController', () => {
  let controller: VoucherController;
  let service: {
    getIndexViewData: jest.Mock;
    isCodeAvailable: jest.Mock;
    getCreateFormViewData: jest.Mock;
    createVoucher: jest.Mock;
    getEditFormViewData: jest.Mock;
    updateVoucher: jest.Mock;
    removeVoucher: jest.Mock;
  };

  beforeEach(async () => {
    service = {
      getIndexViewData: jest.fn(),
      isCodeAvailable: jest.fn(),
      getCreateFormViewData: jest.fn(),
      createVoucher: jest.fn(),
      getEditFormViewData: jest.fn(),
      updateVoucher: jest.fn(),
      removeVoucher: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [VoucherController],
      providers: [
        {
          provide: VoucherService,
          useValue: service,
        },
      ],
    }).compile();

    controller = module.get<VoucherController>(VoucherController);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('renders index view with vouchers from service', async () => {
      const vouchers = [
        {
          id: 'v1',
          code_voucher: 'PROMO10',
          used_count: 3,
          approved_count: 3,
          pending_count: 1,
          remaining_quota: 7,
        },
      ];
      service.getIndexViewData.mockResolvedValue({ vouchers });
      const render = jest.fn();
      const res = { render } as unknown as Response;
      const req = {
        user: { id: 'admin1' },
        flash: jest.fn().mockReturnValue([]),
      } as unknown as Request;

      await controller.findAll(res, req);

      expect(service.getIndexViewData).toHaveBeenCalledTimes(1);
      expect(render).toHaveBeenCalledWith('super_admin/voucher/index', {
        user: { id: 'admin1' },
        vouchers,
        error: undefined,
      });
    });

    it('uses fallbackError when service fails and no flash error exists', async () => {
      service.getIndexViewData.mockResolvedValue({
        vouchers: [],
        fallbackError: 'Gagal memuat data voucher.',
      });
      const render = jest.fn();
      const res = { render } as unknown as Response;
      const req = {
        user: { id: 'admin1' },
        flash: jest.fn().mockReturnValue([]),
      } as unknown as Request;

      await controller.findAll(res, req);

      expect(render).toHaveBeenCalledWith('super_admin/voucher/index', {
        user: { id: 'admin1' },
        vouchers: [],
        error: 'Gagal memuat data voucher.',
      });
    });
  });

  describe('checkCode', () => {
    it('returns available: true when code is not taken', async () => {
      service.isCodeAvailable.mockResolvedValue(true);
      const res = {
        json: jest.fn(),
      } as unknown as Response;

      await controller.checkCode('PROMO123', '', res);

      expect(service.isCodeAvailable).toHaveBeenCalledWith(
        'PROMO123',
        undefined,
      );
      expect(res.json).toHaveBeenCalledWith({ available: true });
    });

    it('returns available: false when code is duplicate', async () => {
      service.isCodeAvailable.mockResolvedValue(false);
      const res = {
        json: jest.fn(),
      } as unknown as Response;

      await controller.checkCode('DUPLICATE', 'v1', res);

      expect(service.isCodeAvailable).toHaveBeenCalledWith('DUPLICATE', 'v1');
      expect(res.json).toHaveBeenCalledWith({ available: false });
    });
  });

  describe('formCreate', () => {
    it('renders create form with courses and users', async () => {
      service.getCreateFormViewData.mockResolvedValue({
        courses: [{ id: 'c1', name: 'Course 1' }],
        users: [{ id: 'u1', username: 'user1' }],
      });
      const render = jest.fn();
      const res = { render } as unknown as Response;
      const req = {
        user: { id: 'admin1' },
        flash: jest.fn().mockReturnValue([]),
      } as unknown as Request;

      await controller.formCreate(res, req);

      expect(render).toHaveBeenCalledWith('super_admin/voucher/create', {
        user: { id: 'admin1' },
        courses: [{ id: 'c1', name: 'Course 1' }],
        users: [{ id: 'u1', username: 'user1' }],
        error: undefined,
      });
    });
  });

  describe('create', () => {
    let req: Partial<Request>;
    let res: { redirect: jest.Mock };

    beforeEach(() => {
      req = {
        flash: jest.fn(),
      };
      res = {
        redirect: jest.fn(),
      };
    });

    it('redirects to /voucher on success', async () => {
      service.createVoucher.mockResolvedValue({
        status: 'ok',
        voucher: { id: 'v1' },
      });
      const spyFlash = jest.spyOn(toastUtil, 'flashToast').mockImplementation();

      await controller.create(
        { code_voucher: 'NEWCODE', type: 'free' },
        res as unknown as Response,
        req as unknown as Request,
      );

      expect(service.createVoucher).toHaveBeenCalledWith({
        code_voucher: 'NEWCODE',
        type: 'free',
      });
      expect(spyFlash).toHaveBeenCalledWith(
        req,
        'Voucher Created',
        'The voucher has been issued successfully.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/voucher');
    });

    it('shows toast error and redirects to /voucher/formCreate when code is duplicate', async () => {
      service.createVoucher.mockResolvedValue({ status: 'duplicate' });
      const spyError = jest
        .spyOn(toastUtil, 'flashToastError')
        .mockImplementation();

      await controller.create(
        { code_voucher: 'DUPLICATE', type: 'free' },
        res as unknown as Response,
        req as unknown as Request,
      );

      expect(spyError).toHaveBeenCalledWith(
        req,
        'Voucher Code Already In Use',
        'That code is already taken by another voucher. Please use a different code.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/voucher/formCreate');
    });

    it('shows generic error toast on failure', async () => {
      service.createVoucher.mockResolvedValue({
        status: 'failed',
        message: 'Invalid quota',
      });
      const spyError = jest
        .spyOn(toastUtil, 'flashToastError')
        .mockImplementation();

      await controller.create(
        { code_voucher: 'BAD', type: 'free' },
        res as unknown as Response,
        req as unknown as Request,
      );

      expect(spyError).toHaveBeenCalledWith(
        req,
        'Voucher Not Created',
        'Invalid quota',
      );
      expect(res.redirect).toHaveBeenCalledWith('/voucher/formCreate');
    });
  });

  describe('formEdit', () => {
    it('renders edit form when voucher is found', async () => {
      service.getEditFormViewData.mockResolvedValue({
        status: 'ok',
        voucher: { id: 'v1', code_voucher: 'PROMO10' },
        usage: {
          used: 1,
          approved: 1,
          pending: 0,
          remaining: 9,
          isExhausted: false,
        },
        courses: [],
        users: [],
      });
      const res = { render: jest.fn(), redirect: jest.fn() };
      const req = {
        user: { id: 'admin1' },
        flash: jest.fn().mockReturnValue([]),
      } as unknown as Request;

      await controller.formEdit('v1', res as unknown as Response, req);

      expect(res.render).toHaveBeenCalledWith('super_admin/voucher/edit', {
        user: { id: 'admin1' },
        voucher: { id: 'v1', code_voucher: 'PROMO10' },
        usage: {
          used: 1,
          approved: 1,
          pending: 0,
          remaining: 9,
          isExhausted: false,
        },
        courses: [],
        users: [],
        error: undefined,
      });
    });

    it('flashes error and redirects to /voucher when voucher is not found', async () => {
      service.getEditFormViewData.mockResolvedValue({
        status: 'not_found',
        message: 'Voucher tidak ditemukan',
      });
      const res = { render: jest.fn(), redirect: jest.fn() };
      const flash = jest.fn();
      const req = {
        user: { id: 'admin1' },
        flash,
      } as unknown as Request;

      await controller.formEdit('missing', res as unknown as Response, req);

      expect(flash).toHaveBeenCalledWith('error', 'Voucher tidak ditemukan');
      expect(res.redirect).toHaveBeenCalledWith('/voucher');
    });
  });

  describe('update', () => {
    let req: Partial<Request>;
    let res: { redirect: jest.Mock };

    beforeEach(() => {
      req = {
        flash: jest.fn(),
      };
      res = {
        redirect: jest.fn(),
      };
    });

    it('redirects to /voucher on success', async () => {
      service.updateVoucher.mockResolvedValue({
        status: 'ok',
        voucher: { id: 'v1' },
      });
      const spyFlash = jest.spyOn(toastUtil, 'flashToast').mockImplementation();

      await controller.update(
        'v1',
        { code_voucher: 'UPDATED' },
        res as unknown as Response,
        req as unknown as Request,
      );

      expect(spyFlash).toHaveBeenCalledWith(
        req,
        'Voucher Updated',
        'The changes to this voucher have been saved.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/voucher');
    });

    it('shows toast error and redirects to edit form when code is duplicate', async () => {
      service.updateVoucher.mockResolvedValue({ status: 'duplicate' });
      const spyError = jest
        .spyOn(toastUtil, 'flashToastError')
        .mockImplementation();

      await controller.update(
        'v1',
        { code_voucher: 'DUPLICATE' },
        res as unknown as Response,
        req as unknown as Request,
      );

      expect(spyError).toHaveBeenCalledWith(
        req,
        'Voucher Code Already In Use',
        'That code is already taken by another voucher. Please use a different code.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/voucher/formEdit/v1');
    });
  });

  describe('remove', () => {
    it('flashes success toast and redirects on delete', async () => {
      service.removeVoucher.mockResolvedValue({ status: 'ok' });
      const spyFlash = jest.spyOn(toastUtil, 'flashToast').mockImplementation();
      const res = { redirect: jest.fn() };
      const req = { flash: jest.fn() } as unknown as Request;

      await controller.remove('v1', res as unknown as Response, req);

      expect(spyFlash).toHaveBeenCalledWith(
        req,
        'Voucher Deleted',
        'The voucher has been removed successfully.',
      );
      expect(res.redirect).toHaveBeenCalledWith('/voucher');
    });

    it('flashes error and redirects when delete fails', async () => {
      service.removeVoucher.mockResolvedValue({
        status: 'failed',
        message: 'Voucher tidak ditemukan',
      });
      const res = { redirect: jest.fn() };
      const flash = jest.fn();
      const req = { flash } as unknown as Request;

      await controller.remove('v1', res as unknown as Response, req);

      expect(flash).toHaveBeenCalledWith('error', 'Voucher tidak ditemukan');
      expect(res.redirect).toHaveBeenCalledWith('/voucher');
    });
  });
});
