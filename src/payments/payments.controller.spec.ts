import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { UploadService } from '../common/upload/upload.service';
import { ApiPaymentController } from './api-payment.controller';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

describe('PaymentsController & ApiPaymentController', () => {
  let controller: PaymentsController;
  let apiController: ApiPaymentController;
  let paymentsService: Record<string, jest.Mock>;

  type MockReq = Omit<Partial<Request>, 'user'> & {
    user?: { id: string; role?: string; [key: string]: unknown };
    flash: jest.Mock;
    get?: jest.Mock;
    headers?: Record<string, string>;
    body?: Record<string, unknown>;
  };

  type MockRes = Partial<Response> & {
    redirect: jest.Mock;
    render: jest.Mock;
    status: jest.Mock;
    json: jest.Mock;
  };

  const createMockRes = (): MockRes => {
    const res: Partial<MockRes> = {
      redirect: jest.fn(),
      render: jest.fn(),
      json: jest.fn(),
    };
    res.status = jest.fn().mockReturnValue(res);
    return res as MockRes;
  };

  beforeEach(async () => {
    paymentsService = {
      resolvePaymentSuccessPage: jest.fn(),
      getPaymentFailedViewData: jest.fn(),
      initiateDirectXenditPayment: jest.fn(),
      submitManualFullPayment: jest.fn(),
      submitManualProofReupload: jest.fn(),
      submitManualDownPayment: jest.fn(),
      submitManualInstallmentMonthProof: jest.fn(),
      reviewManualInstallmentPayment: jest.fn(),
      getReconciledUserPayments: jest.fn(),
      findPaymentHistory: jest.fn(),
      findRegistration: jest.fn(),
      findInstallments: jest.fn(),
      getUserInstallmentDetail: jest.fn(),
      resolveRegistrationPage: jest.fn(),
      getAdminPaymentsOverview: jest.fn(),
      findOne: jest.fn(),
      reviewMainPayment: jest.fn(),
      getEffectivePaymentSettings: jest.fn(),
      updatePaymentChannelSettings: jest.fn(),
      createApiGatewayPayment: jest.fn(),
      createApiMonthlyInstallmentPayment: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PaymentsController, ApiPaymentController],
      providers: [
        { provide: PaymentsService, useValue: paymentsService },
        {
          provide: UploadService,
          useValue: { validateImageDimensions: jest.fn() },
        },
      ],
    }).compile();

    controller = module.get<PaymentsController>(PaymentsController);
    apiController = module.get<ApiPaymentController>(ApiPaymentController);
  });

  it('should define both controllers', () => {
    expect(controller).toBeDefined();
    expect(apiController).toBeDefined();
  });

  describe('PaymentsController.create', () => {
    it('redirects back to the course page with toast error when invoice URL is missing', async () => {
      const mockReq: MockReq = { user: { id: 'u1' }, flash: jest.fn() };
      const mockRes = createMockRes();
      paymentsService.initiateDirectXenditPayment.mockResolvedValue({
        status: 'missing_invoice_url',
        redirectUrl: '/payment/detail/c1',
      });

      await controller.create(
        'u1',
        'c1',
        {},
        mockRes as unknown as Response,
        mockReq as unknown as Request,
      );

      expect(mockRes.redirect).toHaveBeenCalledWith('/payment/detail/c1');
      expect(mockReq.flash).toHaveBeenCalledWith(
        'toastError',
        expect.stringContaining('Payment unavailable'),
      );
    });

    it('redirects to Xendit invoice URL when ready', async () => {
      const mockReq: MockReq = { user: { id: 'u1' }, flash: jest.fn() };
      const mockRes = createMockRes();
      paymentsService.initiateDirectXenditPayment.mockResolvedValue({
        status: 'redirect_invoice',
        redirectUrl: 'https://checkout.xendit.co/x',
      });

      await controller.create(
        'u1',
        'c1',
        {},
        mockRes as unknown as Response,
        mockReq as unknown as Request,
      );

      expect(mockRes.redirect).toHaveBeenCalledWith(
        'https://checkout.xendit.co/x',
      );
      expect(mockReq.flash).not.toHaveBeenCalledWith(
        'toastError',
        expect.anything(),
      );
    });
  });

  describe('PaymentsController.paymentSuccess', () => {
    it('redirects installment payment success to installment tab', async () => {
      const mockReq: MockReq = { user: { id: 'u1' }, flash: jest.fn() };
      const mockRes = createMockRes();
      paymentsService.resolvePaymentSuccessPage.mockResolvedValue({
        action: 'redirect_installment',
        redirectUrl: '/users/profile?tab=history-payment#installment',
      });

      await controller.paymentSuccess(
        'INV-M1-123',
        mockRes as unknown as Response,
        mockReq as unknown as Request,
      );

      expect(mockRes.redirect).toHaveBeenCalledWith(
        '/users/profile?tab=history-payment#installment',
      );
    });

    it('renders payments/index step 3 when order is resolved', async () => {
      const mockReq: MockReq = {
        user: { id: 'u1' },
        flash: jest.fn().mockReturnValue([]),
      };
      const mockRes = createMockRes();
      paymentsService.resolvePaymentSuccessPage.mockResolvedValue({
        action: 'render',
        viewData: {
          layout: 'main',
          title: 'Pembayaran Berhasil',
          order: { id: 'p1' },
          course: { id: 'c1' },
          autoStep: 3,
          referalSourceOptions: [],
          currentStatusOptions: [],
          referalSourceI18nOptions: [],
        },
      });

      await controller.paymentSuccess(
        'INV-123',
        mockRes as unknown as Response,
        mockReq as unknown as Request,
      );

      expect(mockRes.render).toHaveBeenCalledWith(
        'payments/index',
        expect.objectContaining({
          layout: 'main',
          title: 'Pembayaran Berhasil',
          autoStep: 3,
          user: { id: 'u1' },
        }),
      );
    });
  });

  describe('PaymentsController.update', () => {
    it('redirects back to same-origin referer on approval', async () => {
      const mockReq: MockReq = {
        user: { id: 'sa1', role: 'super_admin' },
        flash: jest.fn(),
        headers: { host: 'localhost:3000' },
        get: jest
          .fn()
          .mockReturnValue('http://localhost:3000/payment?filter=pending'),
      };
      const mockRes = createMockRes();
      paymentsService.reviewMainPayment.mockResolvedValue({
        ok: true,
        status: 'approved',
        courseId: 'c1',
      });

      await controller.update(
        'p1',
        'approved',
        {},
        mockRes as unknown as Response,
        mockReq as unknown as Request,
      );

      expect(mockReq.flash).toHaveBeenCalledWith(
        'toast',
        expect.stringContaining('Pembayaran Disetujui'),
      );
      expect(mockRes.redirect).toHaveBeenCalledWith('/payment?filter=pending');
    });

    it('falls back to admin course detail when referer is cross-origin', async () => {
      const mockReq: MockReq = {
        user: { id: 'sa1', role: 'super_admin' },
        flash: jest.fn(),
        headers: { host: 'localhost:3000' },
        get: jest.fn().mockReturnValue('https://evil.example.com/phish'),
      };
      const mockRes = createMockRes();
      paymentsService.reviewMainPayment.mockResolvedValue({
        ok: false,
        reason: 'locked',
        courseId: 'c1',
      });

      await controller.update(
        'p1',
        'rejected',
        {},
        mockRes as unknown as Response,
        mockReq as unknown as Request,
      );

      expect(mockReq.flash).toHaveBeenCalledWith(
        'toastError',
        expect.stringContaining('Status Terkunci'),
      );
      expect(mockRes.redirect).toHaveBeenCalledWith(
        '/program/detail/program/admin/c1',
      );
    });
  });

  describe('ApiPaymentController', () => {
    it('returns 400 when updateSettings fails validation', async () => {
      const mockRes = createMockRes();
      paymentsService.updatePaymentChannelSettings.mockResolvedValue({
        ok: false,
        message: 'Metode pembayaran manual sedang dinonaktifkan sementara.',
      });

      await apiController.updateSettings(
        { manualEnabled: true },
        mockRes as unknown as Response,
      );

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({
        status: 'error',
        message: 'Metode pembayaran manual sedang dinonaktifkan sementara.',
      });
    });

    it('returns redirect_url JSON when createPayment succeeds', async () => {
      const mockReq: MockReq = { user: { id: 'u1' }, flash: jest.fn() };
      const mockRes = createMockRes();
      paymentsService.createApiGatewayPayment.mockResolvedValue({
        ok: true,
        redirect_url: 'https://checkout.xendit.co/inv-1',
        message: 'Mengalihkan ke halaman pembayaran Xendit...',
      });

      await apiController.createPayment(
        { courseId: 'c1', paymentMethod: 'Full Payment' },
        mockRes as unknown as Response,
        mockReq as unknown as Request,
      );

      expect(mockRes.json).toHaveBeenCalledWith({
        status: 'success',
        redirect_url: 'https://checkout.xendit.co/inv-1',
        message: 'Mengalihkan ke halaman pembayaran Xendit...',
      });
    });
  });
});
