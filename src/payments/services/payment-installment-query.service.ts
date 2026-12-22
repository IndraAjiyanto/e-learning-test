import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { MonthlyInstallmentResult } from '../payments.types';
import { Payment } from 'src/entities/payment.entity';
import { Registration } from 'src/entities/registration.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { InstallmentPayment } from 'src/entities/installment-payment.entity';
import { InvoiceService } from 'src/invoice/invoice.service';
import { InstallmentPaymentService } from 'src/installment_payment/installment-payment.service';
import { dateHelpers } from 'src/common/helpers';
import { PaymentEnrollmentService } from './payment-enrollment.service';

@Injectable()
export class PaymentInstallmentQueryService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(Registration)
    private readonly registrationRepository: Repository<Registration>,
    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,
    @Inject(forwardRef(() => InvoiceService))
    private readonly invoiceService: InvoiceService,
    private readonly installmentPaymentService: InstallmentPaymentService,
    private readonly enrollmentService: PaymentEnrollmentService,
  ) {}

  async reconcileUserPayments(userId: string) {
    const stuckPayments = await this.paymentRepository.find({
      where: {
        user: { id: userId },
        process: 'process',
      },
      relations: ['invoice'],
    });
    for (const p of stuckPayments) {
      if (p.invoice?.xendit_invoice_id) {
        await this.invoiceService
          .settleStuckPayment(p.id)
          .catch(() => undefined);
      }
    }

    const parents = await this.paymentRepository.find({
      where: {
        user: { id: userId },
        installment: Not(IsNull()),
      },
      relations: ['invoice'],
    });

    const processRows = (
      await Promise.all(
        parents.map((p) =>
          this.installmentPaymentService.findByPaymentId(p.id),
        ),
      )
    ).flat();
    for (const row of processRows) {
      if (row.status !== 'process' || !row.xendit_invoice_id) continue;
      const res = await this.invoiceService.getXenditInvoiceStatus(
        row.xendit_invoice_id,
      );
      if (res && (res.status === 'PAID' || res.status === 'SETTLED')) {
        row.status = 'approved';
        row.paidAt = res.paidAt || new Date();
        await this.installmentPaymentService.save(row);
      } else if (res && res.status === 'EXPIRED') {
        row.status = 'rejected';
        await this.installmentPaymentService.save(row);
      }
    }
  }

  async buildUserInstallmentDetail(userId: string) {
    const parents = await this.paymentRepository.find({
      where: {
        user: { id: userId },
        installment: Not(IsNull()),
      },
      relations: [
        'course',
        'course.category',
        'installment',
        'invoice',
        'installmentPayments',
      ],
      order: { createdAt: 'DESC' },
    });

    const installmentRows =
      await this.installmentPaymentService.findByPaymentIds(
        parents.map((p) => p.id),
      );

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return parents.map((p) => {
      const schedule = p.installment?.price || [];
      const snapshot = p.pricing_snapshot as {
        downPayment?: { amount?: number };
      } | null;
      const dpAmount =
        snapshot?.downPayment?.amount !== undefined
          ? Number(snapshot.downPayment.amount)
          : Number(p.installment?.downPayment || 0);
      const sumInstallments = schedule.reduce((a, b) => a + (b || 0), 0);
      const totalProgramFee = dpAmount + sumInstallments;

      const rows = installmentRows.filter((r) => r.payment?.id === p.id);
      const monthlyAmounts = schedule.map((amount, index) => {
        const row = rows.find((item) => item.month === index + 1);
        return row?.amount !== null && row?.amount !== undefined
          ? Number(row.amount)
          : Number(amount || 0);
      });
      const paidSet = new Set<number>(
        rows.filter((r) => r.status === 'approved').map((r) => r.month),
      );

      let hasPreviousUnpaid = false;
      const monthlyStatus = schedule.map((amount, i) => {
        const month = i + 1;
        const dpDate = p.dpPaidAt
          ? new Date(p.dpPaidAt)
          : p.createdAt
            ? new Date(p.createdAt)
            : new Date();
        dpDate.setHours(0, 0, 0, 0);
        const storedDate = p.installment?.dueDates?.[month - 1];
        const dueDate = storedDate
          ? dateHelpers.toLocalDate(storedDate)
          : dateHelpers.getMonthlyDueDate(dpDate, month, dpDate.getDate());

        const tx = rows.find((r) => r.month === month);
        const hasSubmittedPayment = Boolean(
          tx && (tx.file || tx.xendit_invoice_id || tx.xendit_invoice_url),
        );
        const isMonthPaid = Boolean(
          paidSet.has(month) || (tx && tx.status === 'approved'),
        );
        const isMonthUnderReview = Boolean(
          hasSubmittedPayment && tx && tx.status === 'process',
        );
        const isMonthRejected = Boolean(tx && tx.status === 'rejected');

        let status: 'paid' | 'process' | 'due' | 'upcoming' | 'rejected' =
          'upcoming';
        if (isMonthPaid) {
          status = 'paid';
        } else if (isMonthUnderReview) {
          status = 'process';
        } else if (isMonthRejected) {
          status = 'rejected';
        } else if (!hasPreviousUnpaid && today.getTime() >= dueDate.getTime()) {
          status = 'due';
        } else {
          status = 'upcoming';
        }

        const isDpApproved =
          p.process === 'approved' ||
          (p as unknown as { status?: unknown }).status === 'paid' ||
          (p.process as string) === 'paid';
        const isPaid = status === 'paid';
        const canPay =
          isDpApproved && !isPaid && !isMonthUnderReview && !hasPreviousUnpaid;
        if (!isPaid) {
          hasPreviousUnpaid = true;
        }

        return {
          month,
          amount: monthlyAmounts[i],
          originalAmount:
            rows.find((row) => row.month === month)?.original_amount ??
            Number(amount || 0),
          discountAmount:
            rows.find((row) => row.month === month)?.discount_amount ?? 0,
          dueDate,
          status,
          txId: tx?.id || null,
          process: isMonthUnderReview
            ? 'process'
            : isMonthRejected
              ? 'rejected'
              : isMonthPaid
                ? 'approved'
                : null,
          file: tx?.file || null,
          xenditInvoiceUrl: tx?.xendit_invoice_url || null,
          canPay,
        };
      });

      const paidMonths = Array.from(paidSet);
      const totalPaid = paidSet.size
        ? dpAmount +
          paidMonths.reduce((acc, m) => acc + (monthlyAmounts[m - 1] || 0), 0)
        : dpAmount;
      const storedTotal =
        rows.length > 0
          ? dpAmount + monthlyAmounts.reduce((sum, amount) => sum + amount, 0)
          : totalProgramFee;

      return {
        id: p.id,
        course: p.course
          ? {
              id: p.course.id,
              name: p.course.name,
              category: p.course.category?.name || null,
              startDate: p.course.startDate,
              endDate: p.course.startEnd,
            }
          : null,
        installment: p.installment
          ? {
              id: p.installment.id,
              month: p.installment.month,
              downPayment: p.installment.downPayment,
              price: p.installment.price,
              dueDates: dateHelpers.toDateOnlyArray(p.installment.dueDates),
            }
          : null,
        process: p.process,
        createdAt: p.createdAt,
        dpPaidAt: p.dpPaidAt,
        planMonth: p.installment?.month || 3,
        downPayment: dpAmount,
        totalProgramFee: storedTotal,
        paidSoFar: totalPaid,
        remainingBalance: storedTotal - totalPaid,
        progressPercentage:
          storedTotal > 0 ? Math.round((totalPaid / storedTotal) * 100) : 0,
        monthly: monthlyStatus,
      };
    });
  }

  async getUserInstallmentDetail(userId: string) {
    await this.reconcileUserPayments(userId).catch(() => undefined);
    return this.buildUserInstallmentDetail(userId);
  }

  async buildPaymentHistory(
    userId: string,
    getInstallmentDetailFn?: (
      uid: string,
    ) => Promise<
      Awaited<
        ReturnType<PaymentInstallmentQueryService['buildUserInstallmentDetail']>
      >
    >,
  ) {
    const [payments, registrations, enrolledCourses] = await Promise.all([
      this.paymentRepository.find({
        where: { user: { id: userId } },
        relations: [
          'user',
          'user.biodata',
          'course',
          'course.category',
          'installment',
          'invoice',
          'registration',
        ],
      }),
      this.registrationRepository.find({
        where: { user: { id: userId } },
        relations: [
          'user',
          'user.biodata',
          'course',
          'course.category',
          'payment',
          'payment.invoice',
        ],
      }),
      this.userCourseRepository.find({
        where: { user: { id: userId } },
        relations: ['course'],
      }),
    ]);

    const enrolledCourseIds = new Set(
      enrolledCourses
        .map((uc) => uc.course?.id)
        .filter((id): id is string => Boolean(id)),
    );

    const statusOf = (process: string) =>
      process === 'approved'
        ? { status: 'paid', statusLabel: 'Paid' }
        : process === 'process'
          ? { status: 'processing', statusLabel: 'Processing' }
          : { status: 'failed', statusLabel: 'Failed' };

    const hasInstallments = payments.some((payment) => !!payment.installment);
    const resolveDetails =
      getInstallmentDetailFn ??
      ((uid: string) => this.getUserInstallmentDetail(uid));
    const installmentDetails = hasInstallments
      ? await resolveDetails(userId).catch(() => [])
      : [];
    const installmentDetailMap = new Map(
      installmentDetails.map((detail) => [detail.id, detail]),
    );

    const rows = [
      ...payments
        .filter((payment) => !payment.registration)
        .map((payment) => {
          const isInstallment = !!payment.installment;
          const installmentDetail = isInstallment
            ? (installmentDetailMap.get(payment.id) ?? null)
            : null;

          const hasPromo =
            payment.course?.promo !== null &&
            payment.course?.promo !== undefined &&
            Number(payment.course.promo) > 0;
          const promoPrice = hasPromo ? Number(payment.course.promo) : null;
          const normalPrice = payment.course?.price
            ? Number(payment.course.price)
            : null;
          const fallbackPrice = promoPrice ?? normalPrice;

          const price =
            payment.invoice?.price !== null &&
            payment.invoice?.price !== undefined
              ? Number(payment.invoice.price)
              : normalPrice;
          const promo =
            payment.invoice?.promo !== null &&
            payment.invoice?.promo !== undefined
              ? Number(payment.invoice.promo)
              : promoPrice;
          const total =
            payment.invoice?.subtotal !== null &&
            payment.invoice?.subtotal !== undefined
              ? Number(payment.invoice.subtotal)
              : payment.invoice?.final_total !== null &&
                  payment.invoice?.final_total !== undefined
                ? Number(payment.invoice.final_total)
                : (fallbackPrice ?? 0);

          const promoCode =
            payment.invoice?.promo_code !== null &&
            payment.invoice?.promo_code !== undefined &&
            Number(payment.invoice.promo_code) > 0
              ? Number(payment.invoice.promo_code)
              : promo && total && promo > total
                ? promo - total
                : 0;

          const discountAmount =
            price && promo && price > promo
              ? price - promo
              : payment.invoice?.discount_amount !== null &&
                  payment.invoice?.discount_amount !== undefined &&
                  Number(payment.invoice.discount_amount) > 0 &&
                  Number(payment.invoice.discount_amount) !== promoCode
                ? Number(payment.invoice.discount_amount)
                : price && total && price > total
                  ? Math.max(0, price - total - promoCode)
                  : 0;

          const invoice = payment.invoice;
          const hasXendit = !!(
            invoice?.xendit_invoice_url ||
            invoice?.xendit_invoice_id ||
            invoice?.xendit_payment_channel
          );
          const paymentChannel = hasXendit ? 'xendit' : 'manual';
          const transactionType = isInstallment
            ? 'installment'
            : 'full payment';

          const courseId = payment.course?.id ?? null;

          return {
            id: payment.id,
            kind: isInstallment ? 'installment' : 'full',
            transactionType,
            transactionKind: transactionType,
            type: transactionType,
            courseId,
            isEnrolled: Boolean(courseId && enrolledCourseIds.has(courseId)),
            courseName: payment.course?.name ?? 'Program',
            categoryName: payment.course?.category?.name ?? null,
            date: invoice?.paid_at ?? payment.createdAt,
            invoiceDate: invoice?.createdAt ?? payment.createdAt,
            paidAt:
              invoice?.paid_at ??
              (payment.process === 'approved'
                ? (invoice?.updatedAt ?? payment.updatedAt ?? payment.createdAt)
                : null),
            method:
              invoice?.payment_method ||
              (isInstallment
                ? 'Installment'
                : paymentChannel === 'manual'
                  ? 'Manual Transfer'
                  : 'Xendit'),
            paymentMethod:
              invoice?.payment_method ||
              (isInstallment
                ? 'Installment'
                : paymentChannel === 'manual'
                  ? 'Manual Transfer'
                  : 'Xendit'),
            paymentChannel,
            channel: paymentChannel,
            amount: total,
            subtotal: total,
            total,
            finalTotal: total,
            discount: discountAmount,
            originalPrice: price,
            price,
            promo,
            promoPrice: promo,
            promoCode,
            voucherCode: payment.voucher_code || invoice?.voucher_code || null,
            proof: payment.file ?? null,
            no: payment.invoice?.invoice_number || payment.no || null,
            paymentLink: payment.invoice?.xendit_invoice_url ?? null,
            referalSource: payment.referalSource || null,
            referal_source: payment.referalSource || null,
            current_status: payment.current_status || null,
            currentStatus: payment.current_status || null,
            keyword:
              payment.referalSource ||
              (isInstallment ? 'Installment Plan' : 'Online Course'),
            userName:
              payment.invoice?.user_fullname ||
              payment.user_fullname ||
              payment.user?.biodata?.fullName ||
              payment.user?.username ||
              null,
            userEmail:
              payment.invoice?.user_email ||
              payment.user_email ||
              payment.user?.email ||
              null,
            userPhone:
              payment.invoice?.user_phone ||
              payment.user_no ||
              payment.user?.biodata?.no ||
              null,
            installmentDetail,
            ...statusOf(payment.process),
          };
        }),
      ...registrations.map((registration) => {
        const hasPromo =
          registration.course?.promo !== null &&
          registration.course?.promo !== undefined &&
          Number(registration.course.promo) > 0;
        const promoPrice = hasPromo ? Number(registration.course.promo) : null;
        const normalPrice = registration.course?.price
          ? Number(registration.course.price)
          : null;
        const subtotal = promoPrice ?? normalPrice;
        const regDiscount =
          normalPrice && promoPrice && normalPrice > promoPrice
            ? normalPrice - promoPrice
            : 0;
        const invoiceNumber =
          registration.no ||
          registration.payment?.invoice?.invoice_number ||
          registration.payment?.no ||
          null;
        const invoiceDate =
          registration.payment?.invoice?.paid_at ||
          registration.payment?.invoice?.createdAt ||
          registration.createdAt;
        const courseId = registration.course?.id ?? null;

        return {
          id: registration.id,
          kind: 'registration',
          transactionType: 'registration',
          transactionKind: 'registration',
          type: 'registration',
          courseId,
          isEnrolled: Boolean(courseId && enrolledCourseIds.has(courseId)),
          courseName: registration.course?.name ?? 'Program',
          categoryName: registration.course?.category?.name ?? null,
          date: invoiceDate,
          invoiceDate,
          paidAt: registration.process === 'approved' ? invoiceDate : null,
          method: 'Registration',
          paymentMethod: 'Registration',
          referalSource: registration.referal_source || null,
          referal_source: registration.referal_source || null,
          current_status: registration.current_status || null,
          currentStatus: registration.current_status || null,
          paymentChannel: 'manual',
          channel: 'manual',
          amount: subtotal,
          subtotal,
          discount: regDiscount,
          originalPrice: normalPrice,
          price: normalPrice,
          promo: promoPrice,
          promoCode: 0,
          finalTotal: subtotal,
          proof: registration.file ?? registration.payment?.file ?? null,
          no: invoiceNumber,
          paymentLink:
            registration.payment?.invoice?.xendit_invoice_url ?? null,
          keyword: registration.referal_source || 'Registration',
          userName:
            registration.user_fullname ||
            registration.user?.biodata?.fullName ||
            registration.user?.username ||
            null,
          userEmail:
            registration.user_email || registration.user?.email || null,
          userPhone:
            registration.user_no || registration.user?.biodata?.no || null,
          installmentDetail: null,
          ...statusOf(registration.process),
        };
      }),
    ];

    return rows.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }

  async findPayment(userId: string) {
    const payments = await this.paymentRepository.find({
      where: {
        user: { id: userId },
        installment: IsNull(),
      },
      relations: ['course', 'course.category', 'installment', 'invoice'],
    });
    return payments || [];
  }

  async findInstallments(userId: string) {
    return await this.paymentRepository.find({
      where: {
        user: { id: userId },
        installment: Not(IsNull()),
      },
      relations: [
        'course',
        'course.category',
        'installment',
        'invoice',
        'installmentPayments',
      ],
      order: { createdAt: 'DESC' },
    });
  }

  async findRegistration(userId: string) {
    return await this.registrationRepository.find({
      where: { user: { id: userId } },
      relations: ['course', 'course.category', 'payment', 'payment.invoice'],
    });
  }

  async findAll() {
    return await this.paymentRepository.find({
      where: { installment: IsNull() },
      relations: ['user', 'course', 'course.category', 'invoice'],
      select: {
        id: true,
        file: true,
        no: true,
        referalSource: true,
        process: true,
        current_status: true,
        user_fullname: true,
        user_email: true,
        user_no: true,
        dpPaidAt: true,
        createdAt: true,
        user: {
          id: true,
          username: true,
          email: true,
        },
        course: {
          id: true,
          name: true,
          category: { id: true, name: true },
        },
        invoice: {
          id: true,
          xendit_invoice_id: true,
          xendit_invoice_url: true,
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  async findAllInstallments() {
    return await this.paymentRepository.find({
      where: { installment: Not(IsNull()) },
      relations: [
        'user',
        'course',
        'course.category',
        'installment',
        'invoice',
        'installmentPayments',
      ],
      select: {
        id: true,
        file: true,
        no: true,
        referalSource: true,
        process: true,
        current_status: true,
        user_fullname: true,
        user_email: true,
        user_no: true,
        dpPaidAt: true,
        pricing_snapshot: true,
        voucher_code: true,
        voucher_discount_total: true,
        createdAt: true,
        user: {
          id: true,
          username: true,
          email: true,
        },
        course: {
          id: true,
          name: true,
          price: true,
          promo: true,
          category: { id: true, name: true },
        },
        installment: {
          id: true,
          month: true,
          downPayment: true,
          price: true,
          dueDates: true,
        },
        installmentPayments: {
          id: true,
          month: true,
          amount: true,
          discount_amount: true,
          status: true,
          file: true,
          xendit_invoice_id: true,
          xendit_invoice_url: true,
          paidAt: true,
        },
        invoice: {
          id: true,
          invoice_number: true,
          price: true,
          subtotal: true,
          discount_amount: true,
          final_total: true,
          payment_method: true,
          xendit_invoice_id: true,
          xendit_invoice_url: true,
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  async findAllRegistrations() {
    return await this.registrationRepository.find({
      relations: [
        'user',
        'course',
        'course.category',
        'payment',
        'payment.invoice',
      ],
    });
  }

  async getInstallmentPaymentByNo(no: string) {
    return this.installmentPaymentService.findByNo(no);
  }

  async updateInstallmentPayment(row: InstallmentPayment) {
    return this.installmentPaymentService.save(row);
  }

  async createMonthlyInstallmentInvoice(
    userId: string,
    parentPaymentId: string,
    month: number,
  ): Promise<MonthlyInstallmentResult> {
    const parent = await this.paymentRepository.findOne({
      where: { id: parentPaymentId },
      relations: ['user', 'course', 'installment', 'installment.course'],
    });
    if (!parent || !parent.installment) {
      throw new Error('Rencana cicilan tidak ditemukan');
    }
    if (parent.process !== 'approved') {
      throw new Error('Pembayaran DP belum lunas/approved');
    }
    if (!parent.dpPaidAt) {
      parent.dpPaidAt = parent.createdAt || new Date();
      await this.paymentRepository.save(parent);
    }
    if (parent.user && parent.user.id !== userId) {
      throw new Error('Payment tidak berhak diakses user ini');
    }

    const schedule = parent.installment.price || [];
    if (month < 1 || month > schedule.length) {
      throw new Error('Nomor cicilan tidak valid');
    }

    const existingRow =
      await this.installmentPaymentService.findOneByPaymentAndMonth(
        parentPaymentId,
        month,
      );
    if (existingRow && existingRow.status === 'approved') {
      throw new Error('Cicilan bulan ini sudah lunas');
    }

    if (month > 1) {
      const existingPayments =
        await this.installmentPaymentService.findByPaymentId(parentPaymentId);
      for (let m = 1; m < month; m++) {
        const prevPayment = existingPayments.find((p) => p.month === m);
        if (!prevPayment || prevPayment.status !== 'approved') {
          throw new Error(
            `Cicilan bulan ${m} belum lunas. Silakan bayar cicilan secara berurutan.`,
          );
        }
      }
    }

    const scheduleAmount = schedule[month - 1];
    if (scheduleAmount === undefined || scheduleAmount === null) {
      throw new Error('Nominal cicilan tidak ditemukan');
    }

    const course = parent.course;
    let row = existingRow;

    if (row) {
      const xenditStatus = row.xendit_invoice_id
        ? await this.invoiceService.getXenditInvoiceStatus(
            row.xendit_invoice_id,
          )
        : null;

      if (
        xenditStatus &&
        (xenditStatus.status === 'PAID' || xenditStatus.status === 'SETTLED')
      ) {
        row.status = 'approved';
        row.paidAt = xenditStatus.paidAt || new Date();
        return await this.installmentPaymentService.save(row);
      }

      if (xenditStatus?.status === 'PENDING' && row.xendit_invoice_url) {
        return {
          blocked: true,
          existingInvoiceUrl: row.xendit_invoice_url,
          message:
            'Invoice bulan ini masih aktif. Lanjutkan pembayaran melalui link yang sudah ada.',
        };
      }

      if (row.original_amount === null || row.original_amount === undefined) {
        row.original_amount = Number(scheduleAmount);
      }
      if (row.discount_amount === null || row.discount_amount === undefined) {
        row.discount_amount = 0;
      }
      const amountToPay =
        row.amount !== null && row.amount !== undefined
          ? Number(row.amount)
          : Math.max(
              0,
              Number(row.original_amount || scheduleAmount) -
                Number(row.discount_amount || 0),
            );
      row.amount = amountToPay;
      row.no = `INV-M${month}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
      row.xendit_invoice_id = '';
      row.xendit_invoice_url = '';
      row.status = 'process';
    } else {
      const originalAmount = Number(scheduleAmount);
      row = await this.installmentPaymentService.create({
        payment: parent,
        month,
        original_amount: originalAmount,
        discount_amount: 0,
        amount: originalAmount,
        status: 'process',
        no: `INV-M${month}-${Date.now()}`,
      });
    }

    const finalAmount =
      row.amount !== null && row.amount !== undefined
        ? Number(row.amount)
        : Number(scheduleAmount);

    return this.invoiceService.createInvoiceForInstallment(
      row,
      finalAmount,
      parent.user?.email || 'guest@example.com',
      course?.name || 'Program',
    );
  }

  async createManualInstallmentPayment(
    userId: string,
    parentPaymentId: string,
    month: number,
    file: string,
    applicant?: Partial<
      Pick<
        Payment,
        | 'referalSource'
        | 'current_status'
        | 'user_fullname'
        | 'user_email'
        | 'user_no'
      >
    >,
  ) {
    if (!file) {
      throw new Error('Bukti pembayaran wajib diunggah');
    }

    const parent = await this.paymentRepository.findOne({
      where: { id: parentPaymentId },
      relations: ['user', 'course', 'installment', 'installment.course'],
    });
    if (!parent || !parent.installment) {
      throw new Error('Rencana cicilan tidak ditemukan');
    }
    if (parent.process !== 'approved') {
      throw new Error('Pembayaran DP belum lunas/approved');
    }
    if (!parent.dpPaidAt) {
      throw new Error('Pembayaran DP belum tercatat');
    }
    if (parent.user && parent.user.id !== userId) {
      throw new Error('Payment tidak berhak diakses user ini');
    }

    if (applicant) {
      let changed = false;
      for (const [key, value] of Object.entries(applicant)) {
        const target = parent as unknown as Record<string, unknown>;
        if (value && !target[key]) {
          target[key] = value;
          changed = true;
        }
      }
      if (changed) {
        await this.paymentRepository.save(parent);
      }
    }

    const schedule = parent.installment.price || [];
    if (month < 1 || month > schedule.length) {
      throw new Error('Nomor cicilan tidak valid');
    }

    const existingRow =
      await this.installmentPaymentService.findOneByPaymentAndMonth(
        parentPaymentId,
        month,
      );
    if (existingRow && existingRow.status === 'approved') {
      throw new Error('Cicilan bulan ini sudah lunas');
    }

    if (month > 1) {
      const existingPayments =
        await this.installmentPaymentService.findByPaymentId(parentPaymentId);
      for (let m = 1; m < month; m++) {
        const prevPayment = existingPayments.find((p) => p.month === m);
        if (!prevPayment || prevPayment.status !== 'approved') {
          throw new Error(
            `Cicilan bulan ${m} belum lunas. Silakan bayar cicilan secara berurutan.`,
          );
        }
      }
    }

    const amount = schedule[month - 1];
    if (amount === undefined || amount === null) {
      throw new Error('Nominal cicilan tidak ditemukan');
    }

    let row = existingRow;
    if (row) {
      if (row.xendit_invoice_id) {
        await this.invoiceService.expireXenditInvoice(row.xendit_invoice_id);
        row.xendit_invoice_id = '';
        row.xendit_invoice_url = '';
      }

      const previousFile = row.file;
      row.amount = amount;
      row.file = file;
      row.status = 'process';
      row.paidAt = null as unknown as Date;
      row = await this.installmentPaymentService.save(row);
      if (previousFile && previousFile !== file) {
        await this.enrollmentService.deleteFile(previousFile);
      }
      return row;
    }

    return this.installmentPaymentService.create({
      payment: parent,
      month,
      amount,
      file,
      status: 'process',
      no: `INV-M${month}-${Date.now()}`,
    });
  }
}
