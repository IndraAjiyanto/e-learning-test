import {
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { UpdatePaymentDto } from '../dto/update-payment.dto';
import {
  InstallmentPricing,
  PaymentFormData,
  XenditOrderResult,
} from '../payments.types';
import { Payment, currentStatus } from 'src/entities/payment.entity';
import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { Installment } from 'src/entities/installment.entity';
import { VoucherService } from 'src/voucher/voucher.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { InstallmentPaymentService } from 'src/installment_payment/installment-payment.service';
import { NotificationService } from 'src/common/notification/notification.service';
import { normalizePhone08 } from 'src/common/helpers/wa.helper';
import { PaymentEnrollmentService } from './payment-enrollment.service';

@Injectable()
export class PaymentCheckoutService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Installment)
    private readonly installmentsRepository: Repository<Installment>,
    private readonly voucherService: VoucherService,
    @Inject(forwardRef(() => InvoiceService))
    private readonly invoiceService: InvoiceService,
    private readonly installmentPaymentService: InstallmentPaymentService,
    private readonly notificationService: NotificationService,
    private readonly enrollmentService: PaymentEnrollmentService,
  ) {}

  calculateInstallmentPricing(
    installment: Installment,
    totalDiscount: number,
  ): InstallmentPricing {
    const downPayment = Math.max(0, Number(installment.downPayment) || 0);
    const monthlyOriginal = (installment.price || []).map((value) =>
      Math.max(0, Number(value) || 0),
    );
    const totalOriginal =
      downPayment + monthlyOriginal.reduce((sum, value) => sum + value, 0);
    const cappedDiscount = Math.min(
      Math.max(0, Number(totalDiscount) || 0),
      totalOriginal,
    );
    const components = [downPayment, ...monthlyOriginal];
    let allocated = 0;
    const discounts = components.map((amount, index) => {
      if (index === components.length - 1) {
        return Math.max(0, cappedDiscount - allocated);
      }
      const discount =
        totalOriginal > 0
          ? Math.floor((amount / totalOriginal) * cappedDiscount)
          : 0;
      allocated += discount;
      return discount;
    });

    return {
      totalOriginal,
      totalDiscount: cappedDiscount,
      downPayment: {
        originalAmount: downPayment,
        discountAmount: discounts[0] || 0,
        amount: Math.max(0, downPayment - (discounts[0] || 0)),
      },
      monthly: monthlyOriginal.map((amount, index) => ({
        month: index + 1,
        originalAmount: amount,
        discountAmount: discounts[index + 1] || 0,
        amount: Math.max(0, amount - (discounts[index + 1] || 0)),
      })),
    };
  }

  async createInstallmentSnapshots(
    payment: Payment,
    pricing: InstallmentPricing,
  ): Promise<void> {
    await this.installmentPaymentService.createMany(
      pricing.monthly.map((item) => ({
        payment,
        month: item.month,
        original_amount: item.originalAmount,
        discount_amount: item.discountAmount,
        amount: item.amount,
        status: 'process',
        no: `INV-M${item.month}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      })),
    );
  }

  async checkPayment(userId: string, courseId: string) {
    const payment = await this.paymentRepository.find({
      where: {
        user: { id: userId },
        course: { id: courseId },
        process: Not('rejected'),
      },
    });
    return payment.length === 0;
  }

  async findUserActivePayment(
    userId: string,
    courseId: string,
  ): Promise<Payment | null> {
    return this.paymentRepository.findOne({
      where: {
        user: { id: userId },
        course: { id: courseId },
        process: In(['process', 'approved']),
      },
      order: { createdAt: 'DESC' },
      relations: ['installment', 'invoice'],
    });
  }

  async create(createPaymentDto: CreatePaymentDto) {
    if (createPaymentDto.user_no) {
      createPaymentDto.user_no = normalizePhone08(createPaymentDto.user_no);
    }
    const user = await this.userRepository.findOne({
      where: { id: createPaymentDto.userId },
    });
    if (!user) {
      return;
    }

    const course = await this.courseRepository.findOne({
      where: { id: createPaymentDto.courseId },
      relations: ['category'],
    });
    if (!course) {
      return;
    }

    const promoCode = createPaymentDto.promoCode;

    if (createPaymentDto.installmentId) {
      const installments = await this.installmentsRepository.findOne({
        where: { id: createPaymentDto.installmentId },
      });
      if (!installments) {
        return;
      }
      const check = await this.checkPayment(
        createPaymentDto.userId,
        createPaymentDto.courseId,
      );
      if (check == false) {
        return false;
      }

      await this.enrollmentService.checkQuota(createPaymentDto.courseId, course);
      const contractTotal =
        (Number(installments.downPayment) || 0) +
        (installments.price || []).reduce(
          (sum, value) => sum + (Number(value) || 0),
          0,
        );
      let discountAmount = 0;
      let appliedVoucherCode: string | null = null;

      if (promoCode) {
        try {
          const validationResult = await this.voucherService.validateVoucher(
            promoCode,
            createPaymentDto.courseId,
            contractTotal,
            createPaymentDto.userId,
          );
          discountAmount = validationResult.discountAmount;
          appliedVoucherCode =
            validationResult.voucher?.code_voucher || promoCode;
        } catch (err: unknown) {
          console.warn(
            '[PaymentsService] Invalid voucher on manual installment:',
            err instanceof Error ? err.message : String(err),
          );
        }
      }

      const pricing = this.calculateInstallmentPricing(
        installments,
        discountAmount,
      );
      const payment: Payment = this.paymentRepository.create({
        ...createPaymentDto,
        user,
        course,
        installment: installments,
        voucher_code: appliedVoucherCode,
        voucher_discount_total: appliedVoucherCode
          ? pricing.totalDiscount
          : null,
        pricing_snapshot: {
          totalOriginal: pricing.totalOriginal,
          totalDiscount: pricing.totalDiscount,
          downPayment: pricing.downPayment,
          monthly: pricing.monthly,
        },
      });
      const saved = await this.paymentRepository.save(payment);
      await this.createInstallmentSnapshots(saved, pricing);

      await this.invoiceService
        .createManualInvoice(
          saved,
          course,
          user,
          installments,
          pricing.downPayment.discountAmount,
          pricing.downPayment.amount,
        )
        .catch((err) => {
          console.error(
            '[PaymentsService] Failed to create manual invoice:',
            err,
          );
        });

      this.notificationService
        .notifySuperAdminNewEnrollment({
          studentName:
            saved.user_fullname ||
            (user.biodata as { fullName?: string })?.fullName ||
            user.username,
          studentEmail: saved.user_email || user.email,
          studentPhone:
            saved.user_no ||
            (user.biodata as { no?: string })?.no ||
            undefined,
          courseName: course.name,
          courseId: course.id,
          paymentType: 'manual',
          invoiceNo: saved.no,
          amount: pricing.downPayment.amount,
          registeredAt: new Date(),
        })
        .catch(() => undefined);

      return saved;
    }

    const check = await this.checkPayment(
      createPaymentDto.userId,
      createPaymentDto.courseId,
    );
    if (check == false) {
      return false;
    }

    await this.enrollmentService.checkQuota(createPaymentDto.courseId, course);
    const promo = course?.promo ? Number(course.promo) : null;
    const price = course?.price ? Number(course.price) : 0;
    const basePrice = promo && promo > 0 ? promo : price;
    let discountAmount = 0;
    let finalTotal = basePrice;
    let appliedVoucherCode: string | null = null;

    if (promoCode) {
      try {
        const validationResult = await this.voucherService.validateVoucher(
          promoCode,
          createPaymentDto.courseId,
          basePrice,
          createPaymentDto.userId,
        );
        discountAmount = validationResult.discountAmount;
        finalTotal = validationResult.finalTotal;
        appliedVoucherCode =
          validationResult.voucher?.code_voucher || promoCode;
      } catch (err: unknown) {
        console.warn(
          '[PaymentsService] Invalid voucher on manual payment:',
          err instanceof Error ? err.message : String(err),
        );
      }
    }

    const payment = this.paymentRepository.create({
      ...createPaymentDto,
      user,
      course,
      voucher_code: appliedVoucherCode,
      voucher_discount_total: appliedVoucherCode
        ? Number(discountAmount)
        : null,
    });
    const saved = await this.paymentRepository.save(payment);
    await this.invoiceService
      .createManualInvoice(
        saved,
        course,
        user,
        undefined,
        discountAmount,
        finalTotal,
      )
      .catch((err) => {
        console.error(
          '[PaymentsService] Failed to create manual invoice:',
          err,
        );
      });

    this.notificationService
      .notifySuperAdminNewEnrollment({
        studentName:
          saved.user_fullname ||
          (user.biodata as { fullName?: string })?.fullName ||
          user.username,
        studentEmail: saved.user_email || user.email,
        studentPhone:
          saved.user_no ||
          (user.biodata as { no?: string })?.no ||
          undefined,
        courseName: course.name,
        courseId: course.id,
        paymentType: 'manual',
        invoiceNo: saved.no,
        amount: finalTotal,
        registeredAt: new Date(),
      })
      .catch(() => undefined);

    return saved;
  }

  async createXenditInvoice(
    userId: string,
    courseId: string,
    paymentMethod: string,
    promoCode?: string,
    formData?: PaymentFormData,
  ): Promise<XenditOrderResult> {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['installments', 'category'],
    });
    if (!course) throw new Error('Course not found');

    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: ['biodata'],
    });
    if (!user) throw new Error('User not found');

    let basePrice =
      course.promo && course.promo > 0 ? course.promo : course.price;
    let selectedInstallment: Installment | null = null;
    if (paymentMethod === 'Installment') {
      if (!course.installments || course.installments.length === 0) {
        throw new Error('Installment plan is not available for this course');
      }
      selectedInstallment = course.installments[0];
      basePrice =
        Number(selectedInstallment.downPayment) +
        (selectedInstallment.price || []).reduce(
          (sum, value) => sum + (Number(value) || 0),
          0,
        );

      const existingPayment = await this.paymentRepository.findOne({
        where: {
          user: { id: userId },
          course: { id: courseId },
          installment: { id: selectedInstallment.id },
        },
        relations: ['invoice'],
      });
      if (existingPayment) {
        if (existingPayment.process === 'approved') {
          return {
            process: 'approved',
            payment: existingPayment,
            invoice: existingPayment.invoice,
          };
        }
        if (existingPayment.invoice) {
          return {
            process: 'process',
            payment: existingPayment,
            invoice: existingPayment.invoice,
          };
        }
        throw new Error(
          'Anda sudah membuat pembayaran cicilan untuk program ini. Silakan lanjutkan pembayaran.',
        );
      }
    }

    let discountAmount = 0;
    let finalTotal = basePrice;
    let appliedVoucherCode: string | null = null;

    if (promoCode) {
      const validationResult = await this.voucherService.validateVoucher(
        promoCode,
        courseId,
        basePrice,
        userId,
      );
      discountAmount = validationResult.discountAmount;
      finalTotal = validationResult.finalTotal;
      appliedVoucherCode = validationResult.voucher?.code_voucher || promoCode;
    }

    await this.enrollmentService.checkQuota(courseId, course);

    const payment = this.paymentRepository.create({
      user,
      course,
      installment: selectedInstallment || undefined,
      process: finalTotal <= 0 ? 'approved' : 'process',
      no: `INV-${Date.now()}`,
      user_fullname: formData?.user_fullname || undefined,
      user_email: formData?.user_email || undefined,
      user_no:
        formData?.user_no || formData?.no
          ? normalizePhone08((formData.user_no || formData.no)!)
          : undefined,
      current_status: (formData?.current_status as currentStatus) || undefined,
      referalSource: formData?.referal_source || undefined,
      attend_program: Boolean(formData?.attend_program),
      voucher_code: appliedVoucherCode,
      voucher_discount_total: appliedVoucherCode
        ? Number(discountAmount)
        : null,
    });

    await this.paymentRepository.save(payment);

    let installmentPricing: InstallmentPricing | null = null;
    if (paymentMethod === 'Installment' && selectedInstallment) {
      installmentPricing = this.calculateInstallmentPricing(
        selectedInstallment,
        discountAmount,
      );
      payment.voucher_discount_total = appliedVoucherCode
        ? installmentPricing.totalDiscount
        : null;
      payment.pricing_snapshot = {
        totalOriginal: installmentPricing.totalOriginal,
        totalDiscount: installmentPricing.totalDiscount,
        downPayment: installmentPricing.downPayment,
        monthly: installmentPricing.monthly,
      };
      payment.process =
        installmentPricing.downPayment.amount <= 0 ? 'approved' : 'process';
      await this.paymentRepository.save(payment);
      await this.createInstallmentSnapshots(payment, installmentPricing);
    }

    if (
      paymentMethod !== 'Installment'
        ? finalTotal <= 0
        : (installmentPricing?.downPayment.amount || 0) <= 0
    ) {
      await this.enrollmentService.addUserToCourse(userId, courseId);
    }

    return this.invoiceService.createInvoiceForPayment(
      payment,
      installmentPricing?.downPayment.amount ?? finalTotal,
      user.email,
      course.name,
      paymentMethod,
      paymentMethod === 'Installment'
        ? installmentPricing?.downPayment.originalAmount || 0
        : basePrice,
      paymentMethod === 'Installment'
        ? installmentPricing?.downPayment.discountAmount || 0
        : discountAmount,
      user,
      course,
    );
  }

  async reuploadManualProof(userId: string, paymentId: string, file: string) {
    if (!file) {
      throw new Error('Bukti pembayaran wajib diunggah');
    }

    const payment = await this.paymentRepository.findOne({
      where: { id: paymentId },
      relations: ['user', 'invoice'],
    });
    if (!payment) {
      throw new Error('Pembayaran tidak ditemukan');
    }
    if (payment.user && payment.user.id !== userId) {
      throw new Error('Payment tidak berhak diakses user ini');
    }
    if (payment.process === 'approved') {
      throw new Error(
        'Pembayaran ini sudah lunas dan diterima. Bukti tidak perlu diunggah lagi.',
      );
    }

    await this.invoiceService.expireAndClearInvoice(payment.invoice);

    const previousFile = payment.file;
    payment.file = file;
    payment.process = 'process';
    const saved = await this.paymentRepository.save(payment);

    if (previousFile && previousFile !== file) {
      await this.enrollmentService.deleteFile(previousFile);
    }

    return saved;
  }

  async findOne(paymentId: string) {
    const payment = await this.paymentRepository.findOne({
      where: { id: paymentId },
      relations: [
        'user',
        'course',
        'course.category',
        'invoice',
        'installment',
        'installmentPayments',
      ],
    });
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    return payment;
  }

  async update(paymentId: string, updatePaymentDto: UpdatePaymentDto) {
    const payment = await this.findOne(paymentId);
    if (!payment) {
      return;
    }
    Object.assign(payment, updatePaymentDto);
    return await this.paymentRepository.save(payment);
  }

  async getPaymentByNo(no: string) {
    return this.paymentRepository.findOne({
      where: { no },
      relations: ['course', 'user', 'invoice', 'installment'],
    });
  }

  async getPaymentById(id: string): Promise<Payment | null> {
    return this.paymentRepository.findOne({
      where: { id },
      relations: ['course', 'user', 'invoice', 'installment'],
    });
  }
}
