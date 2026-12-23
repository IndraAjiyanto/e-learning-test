import {
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { Payment } from 'src/entities/payment.entity';
import { PaymentSettings } from 'src/entities/payment-settings.entity';
import { InstallmentPaymentService } from 'src/installment_payment/installment-payment.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { PaymentSettingsService } from 'src/payment-settings/payment-settings.service';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { UpdatePaymentDto } from '../dto/update-payment.dto';
import {
  buildManualPaymentDto,
  buildPaymentFormSelectOptions,
  extractManualInstallmentApplicant,
  extractPaymentErrorMessage,
  isManualBackedPayment,
  isXenditBackedPayment,
  normalizeApiCheckoutFormData,
  resolveAdminInstallmentReturnUrl,
  resolveRegistrationPaymentMethod,
} from '../mappers/payment.mapper';
import {
  AdminPaymentsOverviewData,
  ApiCreatePaymentInput,
  ApiGatewayRedirectResult,
  ApiInstallmentMonthInput,
  DirectXenditPaymentResult,
  EffectivePaymentSettings,
  ManualInstallmentMonthSubmissionResult,
  ManualPaymentSubmissionResult,
  ManualReuploadSubmissionResult,
  PaymentFailedViewData,
  PaymentSettingsPatchInput,
  PaymentSuccessPageResult,
  RegistrationPageResult,
  ReviewMainPaymentResult,
  ReviewManualInstallmentResult,
  UpdatePaymentSettingsResult,
} from '../payments.types';
import { PaymentCheckoutService } from './payment-checkout.service';
import { PaymentEnrollmentService } from './payment-enrollment.service';
import { PaymentInstallmentQueryService } from './payment-installment-query.service';

const HISTORY_PAYMENT_URL = '/users/profile?tab=history-payment';

@Injectable()
export class PaymentWorkflowService {
  constructor(
    private readonly enrollmentService: PaymentEnrollmentService,
    private readonly checkoutService: PaymentCheckoutService,
    private readonly installmentQueryService: PaymentInstallmentQueryService,
    private readonly paymentSettingsService: PaymentSettingsService,
    private readonly installmentPaymentService: InstallmentPaymentService,
    @Inject(forwardRef(() => InvoiceService))
    private readonly invoiceService: InvoiceService,
  ) {}

  // ======================== XENDIT REDIRECT & DIRECT CHECKOUT ========================

  async resolvePaymentSuccessPage(
    orderId: string,
  ): Promise<PaymentSuccessPageResult> {
    const installment =
      await this.installmentQueryService.getInstallmentPaymentByNo(orderId);
    if (installment) {
      if (installment.status !== 'approved' && installment.xendit_invoice_id) {
        const xenditStatus = await this.invoiceService.getXenditInvoiceStatus(
          installment.xendit_invoice_id,
        );
        if (
          xenditStatus &&
          (xenditStatus.status === 'PAID' || xenditStatus.status === 'SETTLED')
        ) {
          installment.status = 'approved';
          installment.paidAt = xenditStatus.paidAt || new Date();
          await this.installmentQueryService.updateInstallmentPayment(
            installment,
          );
        }
      }
      return {
        action: 'redirect_installment',
        redirectUrl: `${HISTORY_PAYMENT_URL}#installment`,
      };
    }

    const order = await this.checkoutService.getPaymentByNo(orderId);
    if (!order) {
      return {
        action: 'not_found',
        redirectUrl: '/',
      };
    }

    const course = order.course;

    if (order.process !== 'approved') {
      await this.invoiceService
        .settleStuckPayment(order.id)
        .catch(() => undefined);
      const refreshed = await this.checkoutService.getPaymentByNo(orderId);
      if (refreshed) {
        Object.assign(order, refreshed);
      }
    }

    return {
      action: 'render',
      viewData: {
        layout: 'main',
        title: 'Pembayaran Berhasil',
        order,
        course,
        autoStep: 3,
        ...buildPaymentFormSelectOptions(),
      },
    };
  }

  async getPaymentFailedViewData(
    orderId: string,
  ): Promise<PaymentFailedViewData> {
    const order = await this.checkoutService.getPaymentByNo(orderId);
    return {
      layout: 'main',
      title: 'Pembayaran Gagal',
      order,
    };
  }

  async initiateDirectXenditPayment(
    userId: string,
    courseId: string,
    body: Record<string, unknown>,
  ): Promise<DirectXenditPaymentResult> {
    const paymentMethod =
      typeof body?.paymentMethod === 'string'
        ? body.paymentMethod
        : 'XENDIT_UI';
    const orderData = await this.checkoutService.createXenditInvoice(
      userId,
      String(courseId),
      paymentMethod,
      undefined,
      body,
    );

    if (orderData.process === 'approved') {
      return {
        status: 'approved',
        redirectUrl: HISTORY_PAYMENT_URL,
      };
    }

    const invoiceUrl = orderData.invoice?.xendit_invoice_url;
    if (!invoiceUrl) {
      return {
        status: 'missing_invoice_url',
        redirectUrl: `/payment/detail/${courseId}`,
      };
    }

    return {
      status: 'redirect_invoice',
      redirectUrl: invoiceUrl,
    };
  }

  // ======================== MANUAL PROOF SUBMISSION & CLEANUP ========================

  async submitManualFullPayment(params: {
    userId: string;
    courseId: string;
    body: Record<string, unknown>;
    uploadedFile: string;
  }): Promise<ManualPaymentSubmissionResult> {
    const { userId, courseId, body, uploadedFile } = params;
    try {
      const { manual_enabled } = await this.paymentSettingsService.effective();
      if (!manual_enabled) {
        await this.enrollmentService.deleteFile(uploadedFile);
        return {
          ok: false,
          reason: 'method_inactive',
          redirectUrl: HISTORY_PAYMENT_URL,
        };
      }

      const mapped = buildManualPaymentDto({
        userId,
        courseId,
        body,
        uploadedFile,
        invoicePrefix: 'MANF',
      });
      if (!mapped.validPhone) {
        await this.enrollmentService.deleteFile(uploadedFile);
        return {
          ok: false,
          reason: 'invalid_phone',
          redirectUrl: 'back',
        };
      }

      const result = await this.checkoutService.create(mapped.dto);
      if (!result) {
        await this.enrollmentService.deleteFile(uploadedFile);
        return {
          ok: false,
          reason:
            result === false ? 'duplicate_payment' : 'invalid_payment_data',
          redirectUrl: HISTORY_PAYMENT_URL,
        };
      }

      return {
        ok: true,
        redirectUrl: HISTORY_PAYMENT_URL,
      };
    } catch (error: unknown) {
      if (uploadedFile) {
        await this.enrollmentService.deleteFile(uploadedFile);
      }
      return {
        ok: false,
        reason: 'error',
        redirectUrl: HISTORY_PAYMENT_URL,
        message: extractPaymentErrorMessage(
          error,
          'Please try again in a moment.',
        ),
      };
    }
  }

  async submitManualProofReupload(params: {
    userId: string;
    paymentId: string;
    uploadedFile: string;
  }): Promise<ManualReuploadSubmissionResult> {
    const { userId, paymentId, uploadedFile } = params;
    try {
      const parent = await this.checkoutService.getPaymentById(paymentId);
      const isParentManual = isManualBackedPayment(parent);

      const { manual_enabled } = await this.paymentSettingsService.effective();
      if (!manual_enabled && !isParentManual) {
        await this.enrollmentService.deleteFile(uploadedFile);
        return {
          ok: false,
          reason: 'method_inactive',
          redirectUrl: HISTORY_PAYMENT_URL,
        };
      }

      await this.checkoutService.reuploadManualProof(
        userId,
        paymentId,
        uploadedFile,
      );

      return {
        ok: true,
        redirectUrl: HISTORY_PAYMENT_URL,
      };
    } catch (error: unknown) {
      if (uploadedFile) {
        await this.enrollmentService.deleteFile(uploadedFile);
      }
      return {
        ok: false,
        reason: 'error',
        redirectUrl: HISTORY_PAYMENT_URL,
        message: extractPaymentErrorMessage(
          error,
          'Please try again in a moment.',
        ),
      };
    }
  }

  async submitManualDownPayment(params: {
    userId: string;
    courseId: string;
    installmentsId: string;
    body: Record<string, unknown>;
    createPaymentDto?: CreatePaymentDto;
    uploadedFile: string;
  }): Promise<ManualPaymentSubmissionResult> {
    const {
      userId,
      courseId,
      installmentsId,
      body,
      createPaymentDto,
      uploadedFile,
    } = params;
    try {
      const { manual_enabled } = await this.paymentSettingsService.effective();
      if (!manual_enabled) {
        await this.enrollmentService.deleteFile(uploadedFile);
        return {
          ok: false,
          reason: 'method_inactive',
          redirectUrl: HISTORY_PAYMENT_URL,
        };
      }

      const mapped = buildManualPaymentDto({
        userId,
        courseId,
        body,
        uploadedFile,
        invoicePrefix: 'MAND',
        installmentId: installmentsId,
        baseDto: createPaymentDto,
      });
      if (!mapped.validPhone) {
        await this.enrollmentService.deleteFile(uploadedFile);
        return {
          ok: false,
          reason: 'invalid_phone',
          redirectUrl: 'back',
        };
      }

      const result = await this.checkoutService.create(mapped.dto);
      if (!result) {
        await this.enrollmentService.deleteFile(uploadedFile);
        return {
          ok: false,
          reason:
            result === false ? 'duplicate_payment' : 'invalid_payment_data',
          redirectUrl: HISTORY_PAYMENT_URL,
        };
      }

      return {
        ok: true,
        redirectUrl: HISTORY_PAYMENT_URL,
      };
    } catch (error: unknown) {
      if (uploadedFile) {
        await this.enrollmentService.deleteFile(uploadedFile);
      }
      return {
        ok: false,
        reason: 'error',
        redirectUrl: HISTORY_PAYMENT_URL,
        message: extractPaymentErrorMessage(
          error,
          'Please try again in a moment.',
        ),
      };
    }
  }

  async submitManualInstallmentMonthProof(params: {
    userId: string;
    paymentId: string;
    month: string | number;
    body: Record<string, unknown>;
    uploadedFile: string;
  }): Promise<ManualInstallmentMonthSubmissionResult> {
    const { userId, paymentId, month, body, uploadedFile } = params;
    try {
      const parent = await this.checkoutService.getPaymentById(paymentId);
      const isParentManual = isManualBackedPayment(parent);

      const { manual_enabled } = await this.paymentSettingsService.effective();
      if (!manual_enabled && !isParentManual) {
        await this.enrollmentService.deleteFile(uploadedFile);
        return {
          ok: false,
          reason: 'method_inactive',
          redirectUrl: HISTORY_PAYMENT_URL,
        };
      }

      const applicant = extractManualInstallmentApplicant(body);
      await this.installmentQueryService.createManualInstallmentPayment(
        userId,
        paymentId,
        Number(month),
        uploadedFile,
        applicant,
      );

      return {
        ok: true,
        redirectUrl: HISTORY_PAYMENT_URL,
      };
    } catch (error: unknown) {
      if (uploadedFile) {
        await this.enrollmentService.deleteFile(uploadedFile);
      }
      return {
        ok: false,
        reason: 'error',
        redirectUrl: HISTORY_PAYMENT_URL,
        message: extractPaymentErrorMessage(
          error,
          'Please try again in a moment.',
        ),
      };
    }
  }

  // ======================== REGISTRATION & HISTORY QUERIES ========================

  async getReconciledUserPayments(userId: string): Promise<Payment[]> {
    await this.installmentQueryService
      .reconcileUserPayments(userId)
      .catch(() => undefined);
    return this.installmentQueryService.findPayment(userId);
  }

  async resolveRegistrationPage(params: {
    courseId: string;
    userId?: string;
    method?: string;
  }): Promise<RegistrationPageResult> {
    const { courseId, userId, method } = params;
    const course = await this.enrollmentService.findCourse(courseId);
    if (!course) {
      throw new NotFoundException('Program tidak ditemukan');
    }

    if (userId) {
      const activePayment = await this.checkoutService.findUserActivePayment(
        userId,
        courseId,
      );

      if (activePayment) {
        if (activePayment.process === 'approved') {
          return {
            action: 'already_approved',
            redirectUrl: `/program/myProgram/${userId}?courseId=${courseId}`,
          };
        }
        if (activePayment.process === 'process') {
          return {
            action: 'already_processing',
            redirectUrl: HISTORY_PAYMENT_URL,
          };
        }
      }
    }

    const isFull = await this.enrollmentService.isCourseFull(courseId);
    if (isFull) {
      const redirectUrl = course.category?.id
        ? `/category/${course.category.id}`
        : '/courses';
      return {
        action: 'course_full',
        redirectUrl,
      };
    }

    const paymentMethod = resolveRegistrationPaymentMethod(course, method);
    const paymentSettings = await this.paymentSettingsService.effective();

    return {
      action: 'render',
      viewData: {
        course,
        paymentSettings,
        paymentMethod,
        ...buildPaymentFormSelectOptions(),
      },
    };
  }

  // ======================== SUPER ADMIN REVIEW & OVERVIEW ========================

  async getAdminPaymentsOverview(): Promise<AdminPaymentsOverviewData> {
    const [payment, installments] = await Promise.all([
      this.installmentQueryService.findAll(),
      this.installmentQueryService.findAllInstallments(),
    ]);
    return { payment, installments };
  }

  async reviewManualInstallmentPayment(
    id: string,
    proses: string,
  ): Promise<ReviewManualInstallmentResult> {
    try {
      const row = await this.installmentPaymentService.findOneById(id);
      if (!row) {
        return {
          ok: false,
          reason: 'not_found',
          redirectUrl: '/program',
        };
      }

      const courseId = row.payment?.course?.id;
      const detailRedirectUrl = resolveAdminInstallmentReturnUrl(courseId);

      if (row.status === 'approved' || row.status === 'rejected') {
        return {
          ok: false,
          reason: 'locked',
          redirectUrl: detailRedirectUrl,
        };
      }

      const approved = proses === 'approved';
      if (proses === 'approved') {
        row.status = 'approved';
        row.paidAt = new Date();
      } else if (proses === 'rejected') {
        row.status = 'rejected';
      } else {
        return {
          ok: false,
          reason: 'unknown_status',
          proses,
          redirectUrl: '/program',
        };
      }

      await this.installmentPaymentService.save(row);
      return {
        ok: true,
        approved,
        month: row.month,
        redirectUrl: detailRedirectUrl,
      };
    } catch (error: unknown) {
      return {
        ok: false,
        reason: 'error',
        redirectUrl: '/program',
        message: extractPaymentErrorMessage(
          error,
          'Gagal memperbarui status cicilan.',
        ),
      };
    }
  }

  async reviewMainPayment(params: {
    paymentId: string;
    proses: string;
    updatePaymentDto?: UpdatePaymentDto;
  }): Promise<ReviewMainPaymentResult> {
    const { paymentId, proses, updatePaymentDto } = params;
    let resolvedCourseId: string | null | undefined;

    try {
      const payment = await this.checkoutService.getPaymentById(paymentId);
      if (!payment) {
        return {
          ok: false,
          reason: 'not_found',
        };
      }

      const userId = payment.user?.id;
      const courseId = payment.course?.id;
      resolvedCourseId = courseId;

      if (!userId || !courseId) {
        return {
          ok: false,
          reason: 'incomplete_data',
          courseId,
        };
      }

      if (payment.process === 'approved' || payment.process === 'rejected') {
        return {
          ok: false,
          reason: 'locked',
          courseId,
        };
      }

      if (proses !== 'approved' && proses !== 'rejected') {
        return {
          ok: false,
          reason: 'unknown_status',
          courseId,
          proses,
        };
      }

      if (proses === 'approved') {
        const course = await this.enrollmentService.findCourse(courseId);
        if (course?.quota && course.quota > 0) {
          const enrolledCount =
            await this.enrollmentService.countEnrolledStudents(courseId);
          if (enrolledCount >= course.quota) {
            return {
              ok: false,
              reason: 'quota_full',
              courseId,
              quota: course.quota,
            };
          }
        }
      }

      const dto: UpdatePaymentDto = { ...(updatePaymentDto || {}) };
      dto.file = payment.file;
      dto.userId = userId;
      dto.courseId = courseId;
      dto.process = proses;
      if (proses === 'approved' && payment.installment && !payment.dpPaidAt) {
        dto.dpPaidAt = new Date();
      }
      await this.checkoutService.update(paymentId, dto);

      if (proses === 'approved') {
        try {
          await this.enrollmentService.addUserToCourse(userId, courseId);
        } catch (error: unknown) {
          console.warn(
            'Payment approved tapi user belum masuk program:',
            error instanceof Error ? error.message : String(error),
          );
        }
        return {
          ok: true,
          status: 'approved',
          courseId,
        };
      }

      try {
        await this.enrollmentService.removeCourseUser(userId, courseId);
      } catch (error: unknown) {
        console.warn(
          'Payment rejected tapi user tidak terdaftar di program:',
          error instanceof Error ? error.message : String(error),
        );
      }
      return {
        ok: true,
        status: 'rejected',
        courseId,
      };
    } catch (error: unknown) {
      console.error('Gagal memperbarui status payment:', error);
      if (resolvedCourseId === undefined) {
        const fallbackPayment = await this.checkoutService
          .getPaymentById(paymentId)
          .catch(() => null);
        resolvedCourseId = fallbackPayment?.course?.id;
      }
      return {
        ok: false,
        reason: 'error',
        courseId: resolvedCourseId,
        message: extractPaymentErrorMessage(
          error,
          'Gagal memperbarui status pembayaran.',
        ),
      };
    }
  }

  // ======================== JSON API SETTINGS & GATEWAY WORKFLOWS ========================

  getEffectivePaymentSettings(): Promise<EffectivePaymentSettings> {
    return this.paymentSettingsService.effective();
  }

  async updatePaymentChannelSettings(
    body?: PaymentSettingsPatchInput,
  ): Promise<UpdatePaymentSettingsResult> {
    const manualEnabled = body?.manualEnabled ?? body?.manual_enabled;
    const gatewayEnabled = body?.gatewayEnabled ?? body?.gateway_enabled;

    if (manualEnabled === true || body?.manual_enabled === true) {
      return {
        ok: false,
        message: 'Metode pembayaran manual sedang dinonaktifkan sementara.',
      };
    }

    if (
      typeof manualEnabled !== 'boolean' &&
      typeof gatewayEnabled !== 'boolean'
    ) {
      return {
        ok: false,
        message: 'Tidak ada perubahan untuk disimpan.',
      };
    }

    if (gatewayEnabled === true && !process.env.XENDIT_SECRET_KEY) {
      return {
        ok: false,
        message:
          'XENDIT_SECRET_KEY belum dikonfigurasi — gateway tidak bisa diaktifkan.',
      };
    }

    const patch: Partial<PaymentSettings> = {
      manual_enabled: false,
      gateway_enabled: true,
    };

    await this.paymentSettingsService.update(patch);
    const data = await this.paymentSettingsService.effective();
    return {
      ok: true,
      message: 'Kanal pembayaran diperbarui.',
      data,
    };
  }

  async createApiGatewayPayment(params: {
    userId?: string;
    body?: ApiCreatePaymentInput;
  }): Promise<ApiGatewayRedirectResult> {
    try {
      const { userId, body } = params;
      const courseId = body?.courseId;
      const paymentMethod = body?.paymentMethod;
      const promoCode = body?.promoCode;
      const formData = body?.formData;

      if (!userId || !courseId || !paymentMethod) {
        return {
          ok: false,
          message: 'Data tidak lengkap',
        };
      }

      const { gateway_enabled } = await this.paymentSettingsService.effective();
      if (!gateway_enabled) {
        return {
          ok: false,
          message: 'Metode pembayaran gateway sedang nonaktif.',
        };
      }

      const normalizedForm = normalizeApiCheckoutFormData(formData);
      if (!normalizedForm.validPhone) {
        return {
          ok: false,
          message:
            'Nomor WhatsApp tidak valid. Gunakan format diawali 08, 628, atau +628 dengan panjang minimal 10 digit.',
        };
      }

      const orderData = await this.checkoutService.createXenditInvoice(
        userId,
        String(courseId),
        paymentMethod,
        promoCode,
        normalizedForm.formatted,
      );

      if (orderData.process === 'approved') {
        return {
          ok: true,
          redirect_url: HISTORY_PAYMENT_URL,
          message: 'Pendaftaran berhasil! Pembayaran gratis (100% diskon).',
        };
      }

      const invoiceUrl = orderData.invoice?.xendit_invoice_url;
      if (!invoiceUrl) {
        return {
          ok: false,
          message: 'Invoice belum siap. Silakan coba lagi beberapa saat.',
        };
      }

      return {
        ok: true,
        redirect_url: invoiceUrl,
        message: 'Mengalihkan ke halaman pembayaran Xendit...',
      };
    } catch (error: unknown) {
      console.error('Xendit Order Error:', error);
      return {
        ok: false,
        message: extractPaymentErrorMessage(
          error,
          'Terjadi kesalahan saat memproses pembayaran.',
        ),
      };
    }
  }

  async createApiMonthlyInstallmentPayment(params: {
    userId?: string;
    body?: ApiInstallmentMonthInput;
  }): Promise<ApiGatewayRedirectResult> {
    try {
      const { userId, body } = params;
      const paymentId = body?.paymentId;
      const month = body?.month;

      if (!userId || !paymentId || !month) {
        return {
          ok: false,
          message: 'Data tidak lengkap',
        };
      }

      const parent = await this.checkoutService.getPaymentById(paymentId);
      const isXenditContract = isXenditBackedPayment(parent);

      const { gateway_enabled } = await this.paymentSettingsService.effective();
      if (!gateway_enabled && !isXenditContract) {
        return {
          ok: false,
          message: 'Metode pembayaran gateway sedang nonaktif.',
        };
      }

      if (!process.env.XENDIT_SECRET_KEY) {
        return {
          ok: false,
          message: 'Xendit Payment Gateway tidak dikonfigurasi.',
        };
      }

      const orderData =
        await this.installmentQueryService.createMonthlyInstallmentInvoice(
          userId,
          String(paymentId),
          Number(month),
        );

      if ('blocked' in orderData) {
        return {
          ok: true,
          redirect_url: orderData.existingInvoiceUrl,
          message: orderData.message,
        };
      }

      return {
        ok: true,
        redirect_url: orderData.xendit_invoice_url,
        message: 'Mengalihkan ke halaman pembayaran cicilan Xendit...',
      };
    } catch (error: unknown) {
      console.error('Installment Month Payment Error:', error);
      return {
        ok: false,
        message: extractPaymentErrorMessage(
          error,
          'Terjadi kesalahan saat bayar cicilan.',
        ),
      };
    }
  }
}
