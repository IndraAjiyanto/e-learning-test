import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotificationService } from '../common/notification/notification.service';
import { Course } from '../entities/course.entity';
import { Installment } from '../entities/installment.entity';
import { Payment } from '../entities/payment.entity';
import { Registration } from '../entities/registration.entity';
import { Session } from '../entities/session.entity';
import { SessionProgress } from '../entities/session_progress.entity';
import { User } from '../entities/user.entity';
import { UserCourse } from '../entities/user_course.entity';
import { WeekProgress } from '../entities/week_progress.entity';
import { Weeks } from '../entities/weeks.entity';
import { InstallmentPaymentService } from '../installment_payment/installment-payment.service';
import { InvoiceService } from '../invoice/invoice.service';
import { PaymentSettingsService } from '../payment-settings/payment-settings.service';
import { VoucherService } from '../voucher/voucher.service';
import { PaymentsService } from './payments.service';
import { PaymentCheckoutService } from './services/payment-checkout.service';
import { PaymentEnrollmentService } from './services/payment-enrollment.service';
import { PaymentInstallmentQueryService } from './services/payment-installment-query.service';
import { PaymentWorkflowService } from './services/payment-workflow.service';

describe('PaymentsService', () => {
  let service: PaymentsService;
  let enrollmentService: PaymentEnrollmentService;
  let paymentRepo: Record<string, jest.Mock>;
  let courseRepo: Record<string, jest.Mock>;
  let userRepo: Record<string, jest.Mock>;
  let userCourseRepo: Record<string, jest.Mock>;
  let installmentService: Record<string, jest.Mock>;
  let invoiceService: Record<string, jest.Mock>;
  let paymentSettingsService: Record<string, jest.Mock>;

  beforeEach(async () => {
    paymentRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      save: jest.fn((x) => Promise.resolve(x)),
      create: jest.fn(
        (x: Record<string, unknown>): Record<string, unknown> => ({ ...x }),
      ),
    };
    courseRepo = {
      findOne: jest.fn(),
      findOneBy: jest.fn(),
    };
    userRepo = {
      findOne: jest.fn(),
    };
    userCourseRepo = {
      count: jest.fn().mockResolvedValue(0),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      create: jest.fn(
        (x: Record<string, unknown>): Record<string, unknown> => ({ ...x }),
      ),
      save: jest.fn((x) => Promise.resolve(x)),
      remove: jest.fn((x) => Promise.resolve(x)),
    };
    installmentService = {
      findByNo: jest.fn(),
      findOneById: jest.fn(),
      findByPaymentId: jest.fn().mockResolvedValue([]),
      findByPaymentIds: jest.fn().mockResolvedValue([]),
      findOneByPaymentAndMonth: jest.fn(),
      save: jest.fn((x) => Promise.resolve(x)),
      create: jest.fn(
        (x: Record<string, unknown>): Record<string, unknown> => ({
          id: 'i-' + Date.now(),
          ...x,
        }),
      ),
      createMany: jest.fn().mockResolvedValue([]),
    };
    invoiceService = {
      getXenditInvoiceStatus: jest.fn(),
      settleStuckPayment: jest.fn().mockResolvedValue(undefined),
      createInvoiceForPayment: jest.fn(),
      createInvoiceForInstallment: jest.fn(),
      createManualInvoice: jest.fn().mockResolvedValue({}),
      expireXenditInvoice: jest.fn().mockResolvedValue({ expired: true }),
      expireAndClearInvoice: jest.fn().mockResolvedValue(undefined),
    };
    paymentSettingsService = {
      effective: jest.fn().mockResolvedValue({
        manual_enabled: true,
        gateway_enabled: true,
        gateway_hidden_because_key_missing: false,
      }),
      update: jest.fn().mockResolvedValue({}),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        PaymentEnrollmentService,
        PaymentCheckoutService,
        PaymentInstallmentQueryService,
        PaymentWorkflowService,
        { provide: getRepositoryToken(Payment), useValue: paymentRepo },
        { provide: getRepositoryToken(Course), useValue: courseRepo },
        { provide: getRepositoryToken(User), useValue: userRepo },
        {
          provide: getRepositoryToken(Registration),
          useValue: { count: jest.fn().mockResolvedValue(0), find: jest.fn() },
        },
        { provide: getRepositoryToken(Installment), useValue: {} },
        { provide: getRepositoryToken(UserCourse), useValue: userCourseRepo },
        { provide: getRepositoryToken(WeekProgress), useValue: {} },
        { provide: getRepositoryToken(SessionProgress), useValue: {} },
        { provide: getRepositoryToken(Weeks), useValue: {} },
        { provide: getRepositoryToken(Session), useValue: {} },
        { provide: VoucherService, useValue: {} },
        { provide: InvoiceService, useValue: invoiceService },
        { provide: InstallmentPaymentService, useValue: installmentService },
        { provide: PaymentSettingsService, useValue: paymentSettingsService },
        {
          provide: NotificationService,
          useValue: {
            notifySuperAdminNewEnrollment: jest
              .fn()
              .mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    enrollmentService = module.get<PaymentEnrollmentService>(
      PaymentEnrollmentService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('reconcileUserPayments', () => {
    it('calls settleStuckPayment for each process payment with invoice', async () => {
      paymentRepo.find
        .mockResolvedValueOnce([
          {
            id: 'p1',
            process: 'process',
            invoice: { xendit_invoice_id: 'x1' },
          },
          { id: 'p2', process: 'approved', invoice: {} },
        ])
        .mockResolvedValueOnce([]);

      await service.reconcileUserPayments('u1');

      expect(invoiceService.settleStuckPayment).toHaveBeenCalledWith('p1');
      expect(invoiceService.settleStuckPayment).not.toHaveBeenCalledWith('p2');
    });

    it('reconciles installment rows via Xendit status', async () => {
      paymentRepo.find
        .mockResolvedValueOnce([
          { id: 'p1', process: 'approved', invoice: null },
        ])
        .mockResolvedValueOnce([{ id: 'p1' }]);

      installmentService.findByPaymentId.mockResolvedValue([
        { id: 'ip1', month: 2, status: 'process', xendit_invoice_id: 'xi1' },
        { id: 'ip2', month: 3, status: 'process', xendit_invoice_id: null },
      ]);
      invoiceService.getXenditInvoiceStatus.mockResolvedValue({
        status: 'PAID',
        paidAt: new Date('2026-01-01'),
      });

      await service.reconcileUserPayments('u1');

      expect(invoiceService.getXenditInvoiceStatus).toHaveBeenCalledWith('xi1');
      expect(installmentService.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'approved', month: 2 }),
      );
    });

    it('marks expired installment rows as rejected', async () => {
      paymentRepo.find
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 'p1' }]);

      installmentService.findByPaymentId.mockResolvedValue([
        { id: 'ip1', month: 1, status: 'process', xendit_invoice_id: 'xi1' },
      ]);
      invoiceService.getXenditInvoiceStatus.mockResolvedValue({
        status: 'EXPIRED',
      });

      await service.reconcileUserPayments('u1');

      expect(installmentService.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'rejected', month: 1 }),
      );
    });
  });

  describe('getUserInstallmentDetail', () => {
    it('calls reconcileUserPayments first', async () => {
      paymentRepo.find.mockResolvedValue([]);
      installmentService.findByPaymentIds.mockResolvedValue([]);

      const spy = jest
        .spyOn(service, 'reconcileUserPayments')
        .mockResolvedValue(undefined);

      await service.getUserInstallmentDetail('u1');

      expect(spy).toHaveBeenCalledWith('u1');
      spy.mockRestore();
    });

    it('returns enriched detail with monthly schedule', async () => {
      const parent = {
        id: 'p1',
        process: 'approved',
        dpPaidAt: new Date('2030-01-01'),
        createdAt: new Date('2030-01-01'),
        installment: {
          downPayment: 1000000,
          price: [500000, 500000, 500000],
          month: 3,
        },
        course: {
          id: 'c1',
          name: 'UI/UX',
          category: { name: 'Design' },
          startDate: new Date(),
          startEnd: new Date(),
        },
        invoice: {},
      };
      paymentRepo.find.mockResolvedValue([parent]);
      installmentService.findByPaymentIds.mockResolvedValue([
        {
          payment: { id: 'p1' },
          month: 1,
          status: 'approved',
          xendit_invoice_id: 'x1',
          paidAt: new Date('2026-02-01'),
        },
      ]);

      jest.spyOn(service, 'reconcileUserPayments').mockResolvedValue(undefined);

      const result = await service.getUserInstallmentDetail('u1');

      expect(result).toHaveLength(1);
      expect(result[0].totalProgramFee).toBe(2500000);
      expect(result[0].downPayment).toBe(1000000);
      expect(result[0].monthly).toHaveLength(3);
      expect(result[0].monthly[0].status).toBe('paid');
      expect(result[0].monthly[0].canPay).toBe(false);
      expect(result[0].monthly[1].status).toBe('upcoming');
      expect(result[0].monthly[1].canPay).toBe(true);
      expect(result[0].monthly[2].status).toBe('upcoming');
      expect(result[0].monthly[2].canPay).toBe(false);
    });

    it('returns the saved Xendit URL for a pending monthly invoice', async () => {
      paymentRepo.find.mockResolvedValue([
        {
          id: 'p1',
          process: 'approved',
          dpPaidAt: new Date('2030-01-01'),
          createdAt: new Date('2030-01-01'),
          installment: {
            downPayment: 1000000,
            price: [500000],
            month: 1,
          },
          course: { id: 'c1', name: 'UI/UX', category: { name: 'Design' } },
          invoice: {},
        },
      ]);
      installmentService.findByPaymentIds.mockResolvedValue([
        {
          payment: { id: 'p1' },
          month: 1,
          amount: 500000,
          status: 'process',
          xendit_invoice_id: 'xi1',
          xendit_invoice_url: 'https://checkout.xendit.co/invoice-1',
        },
      ]);
      jest.spyOn(service, 'reconcileUserPayments').mockResolvedValue(undefined);

      const result = await service.getUserInstallmentDetail('u1');

      expect(result[0].monthly[0]).toMatchObject({
        status: 'process',
        xenditInvoiceUrl: 'https://checkout.xendit.co/invoice-1',
      });
    });

    it('does not treat snapshot rows without proof as under review', async () => {
      const parent = {
        id: 'p1',
        process: 'approved',
        dpPaidAt: new Date('2030-01-01'),
        createdAt: new Date('2030-01-01'),
        installment: {
          downPayment: 1000000,
          price: [500000, 500000, 500000],
          month: 3,
        },
        course: { id: 'c1', name: 'UI/UX', category: { name: 'Design' } },
        invoice: {},
      };
      paymentRepo.find.mockResolvedValue([parent]);
      installmentService.findByPaymentIds.mockResolvedValue([
        {
          payment: { id: 'p1' },
          month: 1,
          status: 'approved',
          file: 'proof1.jpg',
          paidAt: new Date('2026-02-01'),
        },
        {
          payment: { id: 'p1' },
          month: 2,
          status: 'process',
          file: null,
          xendit_invoice_id: null,
        },
        {
          payment: { id: 'p1' },
          month: 3,
          status: 'process',
          file: null,
          xendit_invoice_id: null,
        },
      ]);

      jest.spyOn(service, 'reconcileUserPayments').mockResolvedValue(undefined);

      const result = await service.getUserInstallmentDetail('u1');

      expect(result[0].monthly[0].status).toBe('paid');
      expect(result[0].monthly[0].canPay).toBe(false);
      expect(result[0].monthly[1].status).toBe('upcoming');
      expect(result[0].monthly[1].canPay).toBe(true);
      expect(result[0].monthly[1].process).toBeNull();
      expect(result[0].monthly[2].status).toBe('upcoming');
      expect(result[0].monthly[2].canPay).toBe(false);
      expect(result[0].monthly[2].process).toBeNull();
    });
  });

  describe('createMonthlyInstallmentInvoice', () => {
    it('throws when parent not found', async () => {
      paymentRepo.findOne.mockResolvedValue(null);
      await expect(
        service.createMonthlyInstallmentInvoice('u1', 'p1', 1),
      ).rejects.toThrow('Rencana cicilan tidak ditemukan');
    });

    it('throws when parent is not process=approved', async () => {
      paymentRepo.findOne.mockResolvedValue({
        process: 'process',
        installment: {},
        user: { id: 'u1' },
      });
      await expect(
        service.createMonthlyInstallmentInvoice('u1', 'p1', 1),
      ).rejects.toThrow('Pembayaran DP belum lunas/approved');
    });

    it('throws when month already paid', async () => {
      paymentRepo.findOne.mockResolvedValue({
        id: 'p1',
        process: 'approved',
        dpPaidAt: new Date(),
        installment: { price: [500000] },
        user: { id: 'u1' },
        course: { name: 'UI/UX' },
      });
      installmentService.findOneByPaymentAndMonth.mockResolvedValue({
        status: 'approved',
      });
      await expect(
        service.createMonthlyInstallmentInvoice('u1', 'p1', 1),
      ).rejects.toThrow('Cicilan bulan ini sudah lunas');
    });

    it('creates installment payment and calls createInvoiceForInstallment', async () => {
      paymentRepo.findOne.mockResolvedValue({
        id: 'p1',
        process: 'approved',
        dpPaidAt: new Date(),
        installment: { price: [500000, 600000] },
        user: { id: 'u1', email: 'a@b.com' },
        course: { name: 'UI/UX' },
      });
      installmentService.findOneByPaymentAndMonth.mockResolvedValue(null);
      installmentService.create.mockResolvedValue({
        id: 'ip1',
        month: 1,
        no: 'INV-M1-123',
      });
      invoiceService.createInvoiceForInstallment.mockResolvedValue({
        id: 'ip1',
        xendit_invoice_url: 'https://x.com',
      });

      const result = await service.createMonthlyInstallmentInvoice(
        'u1',
        'p1',
        1,
      );

      const createCall = (
        installmentService.create.mock.calls as [unknown[]]
      )[0][0] as {
        month: number;
        amount: number;
        payment: { id: string };
      };
      expect(createCall.month).toBe(1);
      expect(createCall.amount).toBe(500000);
      expect(createCall.payment.id).toBe('p1');
      expect(invoiceService.createInvoiceForInstallment).toHaveBeenCalled();
      expect('blocked' in result).toBe(false);
      expect(result).toMatchObject({ xendit_invoice_url: 'https://x.com' });
    });
  });

  describe('reuploadManualProof', () => {
    it('menolak payment yang sudah approved', async () => {
      paymentRepo.findOne.mockResolvedValue({
        id: 'p1',
        process: 'approved',
        user: { id: 'u1' },
        file: 'old.png',
        invoice: null,
      });

      await expect(
        service.reuploadManualProof('u1', 'p1', 'new.png'),
      ).rejects.toThrow('sudah lunas dan diterima');
      expect(paymentRepo.save).not.toHaveBeenCalled();
      expect(invoiceService.expireAndClearInvoice).not.toHaveBeenCalled();
    });

    it('menutup invoice Xendit sebelum attaching bukti manual', async () => {
      const invoice = {
        xendit_invoice_id: 'inv-1',
        xendit_invoice_url: 'https://app.xendit.co/inv-1',
      };
      const payment = {
        id: 'p1',
        process: 'process',
        user: { id: 'u1' },
        file: 'old.png',
        invoice,
      };
      paymentRepo.findOne.mockResolvedValue(payment);

      await service.reuploadManualProof('u1', 'p1', 'new.png');

      expect(invoiceService.expireAndClearInvoice).toHaveBeenCalledWith(
        invoice,
      );
      expect(paymentRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ file: 'new.png', process: 'process' }),
      );
    });
  });

  describe('createManualInstallmentPayment', () => {
    const parentPayment = () => ({
      id: 'p1',
      process: 'approved',
      dpPaidAt: new Date('2026-01-01'),
      user: { id: 'u1' },
      installment: { price: [500000, 500000] },
    });

    it('menutup dan mengosongkan invoice Xendit lama saat reuse baris', async () => {
      paymentRepo.findOne.mockResolvedValue(parentPayment());
      const row: Record<string, unknown> = {
        id: 'ip1',
        status: 'process',
        month: 1,
        file: 'old.png',
        xendit_invoice_id: 'inv-1',
        xendit_invoice_url: 'https://app.xendit.co/inv-1',
      };
      installmentService.findOneByPaymentAndMonth.mockResolvedValue(row);

      await service.createManualInstallmentPayment('u1', 'p1', 1, 'new.png');

      expect(invoiceService.expireXenditInvoice).toHaveBeenCalledWith('inv-1');
      expect(row.xendit_invoice_id).toBe('');
      expect(row.xendit_invoice_url).toBe('');
      expect(installmentService.save).toHaveBeenCalledWith(
        expect.objectContaining({ file: 'new.png', status: 'process' }),
      );
    });

    it('tidak menyentuh Xendit untuk baris yang tidak punya invoice', async () => {
      paymentRepo.findOne.mockResolvedValue(parentPayment());
      installmentService.findOneByPaymentAndMonth.mockResolvedValue({
        id: 'ip1',
        status: 'process',
        month: 1,
        file: 'old.png',
        xendit_invoice_id: null,
        xendit_invoice_url: null,
      });

      await service.createManualInstallmentPayment('u1', 'p1', 1, 'new.png');

      expect(invoiceService.expireXenditInvoice).not.toHaveBeenCalled();
    });
  });

  // ======================== WORKFLOW ORCHESTRATION TESTS ========================

  describe('resolvePaymentSuccessPage', () => {
    it('reconciles PAID installment payment and returns installment redirect', async () => {
      const installment = {
        id: 'ip1',
        status: 'process',
        xendit_invoice_id: 'xi1',
      };
      installmentService.findByNo.mockResolvedValue(installment);
      invoiceService.getXenditInvoiceStatus.mockResolvedValue({
        status: 'PAID',
        paidAt: new Date('2026-03-01'),
      });

      const result = await service.resolvePaymentSuccessPage('INV-M1-123');

      expect(invoiceService.getXenditInvoiceStatus).toHaveBeenCalledWith('xi1');
      expect(installment.status).toBe('approved');
      expect(installmentService.save).toHaveBeenCalledWith(installment);
      expect(result).toEqual({
        action: 'redirect_installment',
        redirectUrl: '/users/profile?tab=history-payment#installment',
      });
    });

    it('does not approve installment when Xendit status is PENDING', async () => {
      const installment = {
        id: 'ip1',
        status: 'process',
        xendit_invoice_id: 'xi1',
      };
      installmentService.findByNo.mockResolvedValue(installment);
      invoiceService.getXenditInvoiceStatus.mockResolvedValue({
        status: 'PENDING',
      });

      await service.resolvePaymentSuccessPage('INV-M1-123');

      expect(installment.status).toBe('process');
      expect(installmentService.save).not.toHaveBeenCalled();
    });

    it('calls settleStuckPayment when main order is not yet approved', async () => {
      const order = {
        id: 'p1',
        no: 'INV-123',
        process: 'process',
        course: { id: 'c1' },
      };
      installmentService.findByNo.mockResolvedValue(null);
      paymentRepo.findOne
        .mockResolvedValueOnce(order)
        .mockResolvedValueOnce({ ...order, process: 'approved' });

      const result = await service.resolvePaymentSuccessPage('INV-123');

      expect(invoiceService.settleStuckPayment).toHaveBeenCalledWith('p1');
      expect(result.action).toBe('render');
      if (result.action === 'render') {
        expect(result.viewData.order.process).toBe('approved');
        expect(result.viewData.autoStep).toBe(3);
      }
    });

    it('skips settleStuckPayment when main order is already approved', async () => {
      installmentService.findByNo.mockResolvedValue(null);
      paymentRepo.findOne.mockResolvedValue({
        id: 'p1',
        no: 'INV-123',
        process: 'approved',
        course: { id: 'c1' },
      });

      await service.resolvePaymentSuccessPage('INV-123');

      expect(invoiceService.settleStuckPayment).not.toHaveBeenCalled();
    });
  });

  describe('submitManualFullPayment & orphan file cleanup', () => {
    it('cleans up uploaded file when manual payment is disabled', async () => {
      const deleteSpy = jest
        .spyOn(enrollmentService, 'deleteFile')
        .mockResolvedValue(undefined);
      paymentSettingsService.effective.mockResolvedValue({
        manual_enabled: false,
        gateway_enabled: true,
        gateway_hidden_because_key_missing: false,
      });

      const result = await service.submitManualFullPayment({
        userId: 'u1',
        courseId: 'c1',
        body: {},
        uploadedFile: '/uploads/payment/orphan.png',
      });

      expect(result).toEqual({
        ok: false,
        reason: 'method_inactive',
        redirectUrl: '/users/profile?tab=history-payment',
      });
      expect(deleteSpy).toHaveBeenCalledWith('/uploads/payment/orphan.png');
    });

    it('cleans up uploaded file and redirects back on invalid phone number', async () => {
      const deleteSpy = jest
        .spyOn(enrollmentService, 'deleteFile')
        .mockResolvedValue(undefined);

      const result = await service.submitManualFullPayment({
        userId: 'u1',
        courseId: 'c1',
        body: { whatsappNumber: '123' },
        uploadedFile: '/uploads/payment/orphan2.png',
      });

      expect(result).toEqual({
        ok: false,
        reason: 'invalid_phone',
        redirectUrl: 'back',
      });
      expect(deleteSpy).toHaveBeenCalledWith('/uploads/payment/orphan2.png');
    });
  });

  describe('resolveRegistrationPage', () => {
    it('throws NotFoundException when course does not exist', async () => {
      courseRepo.findOne.mockResolvedValue(null);

      await expect(
        service.resolveRegistrationPage({ courseId: 'missing' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('redirects approved active payment to myProgram', async () => {
      courseRepo.findOne.mockResolvedValue({ id: 'c1', installments: [] });
      paymentRepo.findOne.mockResolvedValue({ id: 'p1', process: 'approved' });

      const result = await service.resolveRegistrationPage({
        courseId: 'c1',
        userId: 'u1',
      });

      expect(result).toEqual({
        action: 'already_approved',
        redirectUrl: '/program/myProgram/u1?courseId=c1',
      });
    });

    it('redirects when course quota is full to category page', async () => {
      courseRepo.findOne.mockResolvedValue({
        id: 'c1',
        quota: 5,
        checkPaid: true,
        category: { id: 'cat-1' },
        installments: [],
      });
      paymentRepo.findOne.mockResolvedValue(null);
      userCourseRepo.count.mockResolvedValue(5);

      const result = await service.resolveRegistrationPage({
        courseId: 'c1',
        userId: 'u1',
      });

      expect(result).toEqual({
        action: 'course_full',
        redirectUrl: '/category/cat-1',
      });
    });
  });

  describe('reviewManualInstallmentPayment & reviewMainPayment', () => {
    it('locks reviewManualInstallmentPayment once approved or rejected', async () => {
      installmentService.findOneById.mockResolvedValue({
        id: 'ip1',
        status: 'approved',
        month: 1,
        payment: { course: { id: 'c1' } },
      });

      const result = await service.reviewManualInstallmentPayment(
        'ip1',
        'rejected',
      );

      expect(result).toEqual({
        ok: false,
        reason: 'locked',
        redirectUrl: '/program/detail/program/admin/c1',
      });
      expect(installmentService.save).not.toHaveBeenCalled();
    });

    it('rejects reviewMainPayment when course quota is already reached', async () => {
      paymentRepo.findOne.mockResolvedValue({
        id: 'p1',
        process: 'process',
        file: '/uploads/p.png',
        user: { id: 'u1' },
        course: { id: 'c1' },
      });
      courseRepo.findOne.mockResolvedValue({ id: 'c1', quota: 10 });
      userCourseRepo.count.mockResolvedValue(10);

      const result = await service.reviewMainPayment({
        paymentId: 'p1',
        proses: 'approved',
      });

      expect(result).toEqual({
        ok: false,
        reason: 'quota_full',
        courseId: 'c1',
        quota: 10,
      });
      expect(paymentRepo.save).not.toHaveBeenCalled();
    });

    it('approves DP payment, sets dpPaidAt, and enrolls user in course', async () => {
      const payment = {
        id: 'p1',
        process: 'process',
        file: '/uploads/p.png',
        installment: { id: 'inst-1' },
        dpPaidAt: null,
        user: { id: 'u1' },
        course: { id: 'c1' },
      };
      paymentRepo.findOne.mockResolvedValue(payment);
      courseRepo.findOne.mockResolvedValue({ id: 'c1', quota: 10, weeks: [] });
      userCourseRepo.count.mockResolvedValue(2);
      userRepo.findOne.mockResolvedValue({ id: 'u1' });
      userCourseRepo.findOne.mockResolvedValue(null);

      const result = await service.reviewMainPayment({
        paymentId: 'p1',
        proses: 'approved',
      });

      expect(result).toEqual({
        ok: true,
        status: 'approved',
        courseId: 'c1',
      });
      expect(paymentRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          process: 'approved',
          dpPaidAt: expect.any(Date) as Date,
        }),
      );
      expect(userCourseRepo.save).toHaveBeenCalled();
    });
  });

  describe('API gateway workflows', () => {
    it('blocks enabling manual payment in updatePaymentChannelSettings', async () => {
      const result = await service.updatePaymentChannelSettings({
        manualEnabled: true,
      });
      expect(result).toEqual({
        ok: false,
        message: 'Metode pembayaran manual sedang dinonaktifkan sementara.',
      });
    });

    it('returns existing pending invoice URL when monthly installment is blocked', async () => {
      const prevKey = process.env.XENDIT_SECRET_KEY;
      process.env.XENDIT_SECRET_KEY = 'xnd_test_key';
      try {
        paymentRepo.findOne.mockResolvedValue({
          id: 'p1',
          process: 'approved',
          dpPaidAt: new Date(),
          user: { id: 'u1', email: 'u@example.com' },
          course: { id: 'c1', name: 'UI/UX' },
          installment: { price: [500000] },
          invoice: { xendit_invoice_id: 'xi-parent' },
        });
        installmentService.findOneByPaymentAndMonth.mockResolvedValue({
          id: 'ip1',
          month: 1,
          status: 'process',
          xendit_invoice_id: 'xi-m1',
          xendit_invoice_url: 'https://checkout.xendit.co/existing',
        });
        invoiceService.getXenditInvoiceStatus.mockResolvedValue({
          status: 'PENDING',
        });

        const result = await service.createApiMonthlyInstallmentPayment({
          userId: 'u1',
          body: { paymentId: 'p1', month: 1 },
        });

        expect(result).toEqual({
          ok: true,
          redirect_url: 'https://checkout.xendit.co/existing',
          message:
            'Invoice bulan ini masih aktif. Lanjutkan pembayaran melalui link yang sudah ada.',
        });
      } finally {
        if (prevKey === undefined) {
          delete process.env.XENDIT_SECRET_KEY;
        } else {
          process.env.XENDIT_SECRET_KEY = prevKey;
        }
      }
    });
  });
});
