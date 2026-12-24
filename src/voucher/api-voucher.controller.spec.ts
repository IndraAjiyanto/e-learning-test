import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { ApiVoucherController } from './api-voucher.controller';
import { VoucherService } from './voucher.service';

describe('ApiVoucherController', () => {
  let controller: ApiVoucherController;
  let service: {
    validateVoucherForApi: jest.Mock;
  };

  beforeEach(async () => {
    service = {
      validateVoucherForApi: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ApiVoucherController],
      providers: [
        {
          provide: VoucherService,
          useValue: service,
        },
      ],
    }).compile();

    controller = module.get<ApiVoucherController>(ApiVoucherController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns json directly on 200 success', async () => {
    const body = {
      status: 'success' as const,
      data: {
        subtotal: 100000,
        discount_amount: 10000,
        final_total: 90000,
        promo_code: 'PROMO10',
      },
      message: 'Kode promo berhasil diterapkan!',
    };
    service.validateVoucherForApi.mockResolvedValue({
      statusCode: 200,
      body,
    });

    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const res = { json, status } as unknown as Response;
    const req = { user: { id: 'u1' } } as unknown as Request;

    await controller.validate(
      { code: 'promo10', courseId: 'c1', subtotal: 100000 },
      res,
      req,
    );

    expect(service.validateVoucherForApi).toHaveBeenCalledWith(
      { code: 'promo10', courseId: 'c1', subtotal: 100000 },
      'u1',
    );
    expect(status).not.toHaveBeenCalled();
    expect(json).toHaveBeenCalledWith(body);
  });

  it('returns status code and error body on 400 or 401 failure', async () => {
    service.validateVoucherForApi.mockResolvedValue({
      statusCode: 401,
      body: { status: 'error', message: 'Silakan login terlebih dahulu' },
    });

    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const res = { json, status } as unknown as Response;
    const req = {} as unknown as Request;

    await controller.validate(
      { code: 'promo10', courseId: 'c1', subtotal: 100000 },
      res,
      req,
    );

    expect(status).toHaveBeenCalledWith(401);
    expect(json).toHaveBeenCalledWith({
      status: 'error',
      message: 'Silakan login terlebih dahulu',
    });
  });
});
