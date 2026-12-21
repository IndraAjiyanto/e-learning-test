import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Payment } from 'src/entities/payment.entity';
import { In, IsNull, Not, Repository } from 'typeorm';
import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { Registration } from 'src/entities/registration.entity';
import { Installment } from 'src/entities/installment.entity';
import { Session } from 'src/entities/session.entity';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { VoucherService } from 'src/voucher/voucher.service';
import * as fs from 'fs/promises';
import * as path from 'path';
import { InvoiceService } from 'src/invoice/invoice.service';
import { InstallmentPaymentService } from 'src/installment_payment/installment-payment.service';
import { InstallmentPayment } from 'src/entities/installment-payment.entity';
import { Invoice } from 'src/entities/invoice.entity';
import { dateHelpers } from 'src/common/helpers';
import { normalizePhone08 } from 'src/common/helpers/wa.helper';
import { NotificationService } from 'src/common/notification/notification.service';

// Hasil `createXenditInvoice`. Kalau payment-nya sudah pernah dibuat, service
// mengembalikan objek ringkas yang menyertakan invoice lama; kalau baru, objek
// `Payment` yang sama dengan `createInvoiceForPayment`.
export interface PaymentFormData {
  user_fullname?: string;
  user_email?: string;
  user_no?: string;
  no?: string;
  current_status?: string;
  referal_source?: string | null;
  attend_program?: boolean | string;
}

export type XenditOrderResult =
  | { process: 'approved' | 'process'; payment: Payment; invoice: Invoice }
  | Payment;

// Hasil `createMonthlyInstallmentInvoice`. `blocked: true` berarti invoice bulan
// itu masih PENDING di Xendit, jadi pemanggil harus mengarahkan user ke link yang
// sudah ada alih-alih membuat invoice kedua yang bisa dibayar dua kali.
export type MonthlyInstallmentResult =
  | { blocked: true; existingInvoiceUrl: string; message: string }
  | InstallmentPayment;

interface InstallmentPricing {
  totalOriginal: number;
  totalDiscount: number;
  downPayment: {
    originalAmount: number;
    discountAmount: number;
    amount: number;
  };
  monthly: Array<{
    month: number;
    originalAmount: number;
    discountAmount: number;
    amount: number;
  }>;
}

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Registration)
    private readonly registrationRepository: Repository<Registration>,
    @InjectRepository(Installment)
    private readonly installmentsRepository: Repository<Installment>,
    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,
    @InjectRepository(WeekProgress)
    private readonly weekProgressRepository: Repository<WeekProgress>,
    @InjectRepository(SessionProgress)
    private readonly sessionProgressRepository: Repository<SessionProgress>,
    @InjectRepository(Weeks)
    private readonly weeksRepository: Repository<Weeks>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    private readonly voucherService: VoucherService,
    @Inject(forwardRef(() => InvoiceService))
    private readonly invoiceService: InvoiceService,
    private readonly installmentPaymentService: InstallmentPaymentService,
    private readonly notificationService: NotificationService,
  ) {}

  private calculateInstallmentPricing(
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

  private async createInstallmentSnapshots(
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

  async checkQuota(courseId: string, existingCourse?: Course): Promise<void> {
    const course =
      existingCourse ||
      (await this.courseRepository.findOne({
        where: { id: courseId },
      }));
    if (!course) return;

    if (
      course.quota !== null &&
      course.quota !== undefined &&
      course.quota > 0
    ) {
      const [pendingCount, enrolledCount] = await Promise.all([
        course.checkPaid
          ? this.paymentRepository.count({
              where: { course: { id: courseId }, process: 'process' },
            })
          : this.registrationRepository.count({
              where: { course: { id: courseId }, process: 'process' },
            }),
        this.userCourseRepository.count({
          where: { course: { id: courseId } },
        }),
      ]);
      if (pendingCount + enrolledCount >= course.quota) {
        throw new BadRequestException('Kuota peserta untuk program ini sudah penuh');
      }
    }
  }

  async countEnrolledStudents(courseId: string): Promise<number> {
    return await this.userCourseRepository.count({
      where: { course: { id: courseId } },
    });
  }

  async isCourseFull(courseId: string): Promise<boolean> {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });
    if (
      !course ||
      course.quota === null ||
      course.quota === undefined ||
      course.quota <= 0
    ) {
      return false;
    }
    const [pendingCount, enrolledCount] = await Promise.all([
      course.checkPaid
        ? this.paymentRepository.count({
            where: { course: { id: courseId }, process: 'process' },
          })
        : this.registrationRepository.count({
            where: { course: { id: courseId }, process: 'process' },
          }),
      this.userCourseRepository.count({
        where: { course: { id: courseId } },
      }),
    ]);
    return pendingCount + enrolledCount >= course.quota;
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
      } else {
        await this.checkQuota(createPaymentDto.courseId, course);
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
          user: user,
          course: course,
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

        // Notifikasi super_admin: pendaftar baru via pembayaran manual cicilan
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
    }

    const check = await this.checkPayment(
      createPaymentDto.userId,
      createPaymentDto.courseId,
    );
    if (check == false) {
      return false;
    } else {
      await this.checkQuota(createPaymentDto.courseId, course);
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
        user: user,
        course: course,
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

      // Notifikasi super_admin: pendaftar baru via pembayaran manual full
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
  }

  async addUserToCourse(userId: string, courseId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: [],
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['weeks', 'weeks.session'],
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const alreadyJoined = await this.userCourseRepository.findOne({
      where: { user: { id: userId }, course: { id: courseId } },
    });
    if (alreadyJoined) {
      throw new BadRequestException('User already joined the program');
    }

    if (
      course.quota !== null &&
      course.quota !== undefined &&
      course.quota > 0
    ) {
      const enrolledCount = await this.userCourseRepository.count({
        where: { course: { id: courseId } },
      });
      if (enrolledCount >= course.quota) {
        throw new BadRequestException('Kuota peserta untuk program ini sudah penuh');
      }
    }

    const userCourses = this.userCourseRepository.create({
      progress: false,
      user: user,
      course: course,
    });

    await this.userCourseRepository.save(userCourses);

    if (course.weeks.length > 0) {
      const weeks = await this.weeksRepository.findOne({
        where: { course: { id: courseId }, weekNumber: 1 },
        relations: ['session'],
      });
      const lastWeek = await this.weeksRepository.findOne({
        where: { course: { id: courseId }, isFinal: true },
      });
      if (weeks) {
        const existingWeekProgress = await this.weekProgressRepository.findOne({
          where: {
            week: { id: weeks.id },
            user: { id: userId },
          },
        });
        if (existingWeekProgress) {
          await this.weekProgressRepository.save({
            id: existingWeekProgress.id,
            week: weeks,
            user: user,
            process: true,
            quiz: false,
          });
        } else {
          await this.weekProgressRepository.save({
            week: weeks,
            user: user,
            process: true,
            quiz: false,
          });
        }

        const session = await this.sessionRepository.findOne({
          where: { weeks: { id: weeks.id }, sessionOrder: 1 },
          relations: [],
        });
        if (session) {
          const existingSessionProgress =
            await this.sessionProgressRepository.findOne({
              where: { session: { id: session.id }, user: { id: userId } },
            });
          if (existingSessionProgress) {
            await this.sessionProgressRepository.save({
              id: existingSessionProgress.id,
              session: session,
              user: user,
              isAttended: true,
              logbook: false,
            });
          } else {
            await this.sessionProgressRepository.save({
              session: session,
              user: user,
              isAttended: true,
              logbook: false,
            });
          }
        }
      } else if (lastWeek) {
        const lastWeekProgress = await this.weekProgressRepository.findOne({
          where: {
            week: { id: lastWeek.id },
            user: { id: userId },
            process: true,
            quiz: true,
          },
        });
        if (lastWeekProgress) {
          await this.userCourseRepository.update(userCourses.id, {
            progress: true,
          });
        }
      }
    }
  }

  async removeCourseUser(
    userId: string,
    courseId: string,
  ): Promise<UserCourse> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const userCourse = await this.userCourseRepository.findOne({
      where: { user: { id: userId }, course: { id: courseId } },
    });
    if (!userCourse) {
      throw new BadRequestException('User is not enrolled in this program');
    }

    return await this.userCourseRepository.remove(userCourse);
  }

  async checkPayment(userId: string, courseId: string) {
    const payment = await this.paymentRepository.find({
      where: {
        user: { id: userId },
        course: { id: courseId },
        process: Not('rejected'),
      },
    });
    if (payment.length) {
      return false;
    } else {
      return true;
    }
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

  async findCourse(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['weeks', 'category', 'installments'],
    });
    if (!course) {
      return;
    } else {
      return course;
    }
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

  /**
   * Satu daftar riwayat pembayaran untuk area student.
   *
   * Desainnya (docs/design/user-area/payment-history.png) memperlihatkan SATU
   * daftar, bukan tiga sub-tab, jadi tiga sumber di bawah digabung dan
   * dinormalkan di sini supaya template tidak perlu tahu bentuk aslinya:
   *   - pembayaran lunas   (payments tanpa installment)
   *   - pembayaran cicilan (payments dengan installment)
   *   - pendaftaran        (registrations)
   *
   * Status memakai tiga nilai yang memang ada di database. Desain juga
   * menggambarkan "Pending", tetapi tidak ada padanannya di enum ProcessStatus,
   * jadi tidak diada-adakan.
   */
  async findPaymentHistory(userId: string) {
    await this.reconcileUserPayments(userId).catch(() => undefined);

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
    const installmentDetails = hasInstallments
      ? await this.getUserInstallmentDetail(userId).catch(() => [])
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
          // Sesuai aturan task: Data "total" di ambil dari table invoice column "subtotal"
          const total =
            payment.invoice?.subtotal !== null &&
            payment.invoice?.subtotal !== undefined
              ? Number(payment.invoice.subtotal)
              : payment.invoice?.final_total !== null &&
                  payment.invoice?.final_total !== undefined
                ? Number(payment.invoice.final_total)
                : (fallbackPrice ?? 0);

          // Potongan voucher promo code: prioritas kolom promo_code, fallback ke selisih (promo - total) jika promo_code kosong
          const promoCode =
            payment.invoice?.promo_code !== null &&
            payment.invoice?.promo_code !== undefined &&
            Number(payment.invoice.promo_code) > 0
              ? Number(payment.invoice.promo_code)
              : promo && total && promo > total
                ? promo - total
                : 0;

          // Diskon kursus: potongan dari harga normal ke promo kursus (misal normal 5jt, promo 4.5jt -> diskon 500rb)
          // Fallback berurutan: selisih (price - promo) -> discount_amount DB -> selisih (price - total - promoCode)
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
            total: total,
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
          invoiceDate: invoiceDate,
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

  // Reconcile pembayaran yang masih 'process' dengan status terbaru dari Xendit.
  // Menutup celah: user sudah bayar di Xendit tapi webhook/redireksi gagal tercatat.
  async reconcileUserPayments(userId: string) {
    // 1) Full payment & DP cicilan yang masih 'process' -> cek ke Xendit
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

    // 2) Parent cicilan (untuk lookup cicilan bulanan)
    const parents = await this.paymentRepository.find({
      where: {
        user: { id: userId },
        installment: Not(IsNull()),
      },
      relations: ['invoice'],
    });

    // 3) Cicilan bulanan yang masih 'process' -> cek ke Xendit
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

  async getUserInstallmentDetail(userId: string) {
    // Cek & perbarui status pembayaran yang masih menggantung ke Xendit
    await this.reconcileUserPayments(userId).catch(() => undefined);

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

  async findRegistration(userId: string) {
    console.log('🔵 [PaymentsService] findRegistration for userId:', userId);
    const result = await this.registrationRepository.find({
      where: { user: { id: userId } },
      relations: ['course', 'course.category', 'payment', 'payment.invoice'],
    });
    console.log('🔵 [PaymentsService] findRegistration result:', result);
    return result;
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
          category: {
            id: true,
            name: true,
          },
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
          category: {
            id: true,
            name: true,
          },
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
    } else {
      return payment;
    }
  }

  async update(paymentId: string, updatePaymentDto: UpdatePaymentDto) {
    const payment = await this.findOne(paymentId);
    if (!payment) {
      return;
    }
    Object.assign(payment, updatePaymentDto);
    return await this.paymentRepository.save(payment);
  }

  async deleteFile(url: string) {
    if (!url) return;

    try {
      const filePath = path.join(process.cwd(), 'public', url);

      await fs.unlink(filePath);
    } catch {
      // ignore
    }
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

      // Cegah duplikasi: installment hanya boleh terhubung ke satu payment (OneToOne)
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

    // Pengecekan kapasitas / kuota program sebelum membuat invoice / payment
    await this.checkQuota(courseId, course);

    const payment = this.paymentRepository.create({
      user: user,
      course: course,
      installment: selectedInstallment || undefined,
      process: finalTotal <= 0 ? 'approved' : 'process',
      no: `INV-${Date.now()}`,
      // Simpan data dari form
      user_fullname: formData?.user_fullname || undefined,
      user_email: formData?.user_email || undefined,
      user_no:
        formData?.user_no || formData?.no
          ? normalizePhone08((formData.user_no || formData.no)!)
          : undefined,
      current_status:
        (formData?.current_status as import('../entities/payment.entity').currentStatus) ||
        undefined,
      referalSource: formData?.referal_source || undefined,
      attend_program: formData?.attend_program ? true : false,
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
      await this.addUserToCourse(userId, courseId);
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

  // Get payment by No
  async getPaymentByNo(no: string) {
    return this.paymentRepository.findOne({
      where: { no },
      relations: ['course', 'user', 'invoice', 'installment'],
    });
  }

  // Get payment by ID
  async getPaymentById(id: string): Promise<Payment | null> {
    return this.paymentRepository.findOne({
      where: { id },
      relations: ['course', 'user', 'invoice', 'installment'],
    });
  }

  // Get installment payment by No (table installment_payments)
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

    // Sequential payment check: all previous months must be paid first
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
      // Status invoice Xendit yang sudah ada dicek sekali di sini, lalu dipakai
      // untuk tiga keputusan: sudah lunas (tandai lunas), masih aktif (jangan
      // buat invoice kedua), atau sudah mati (biarkan di-regenerate di bawah).
      const xenditStatus = row.xendit_invoice_id
        ? await this.invoiceService.getXenditInvoiceStatus(
            row.xendit_invoice_id,
          )
        : null;

      // Cegah double-charge: jika invoice lama ternyata sudah dibayar di Xendit
      // (webhook mungkin gagal), tandai lunas tanpa membuat invoice baru.
      if (
        xenditStatus &&
        (xenditStatus.status === 'PAID' || xenditStatus.status === 'SETTLED')
      ) {
        row.status = 'approved';
        row.paidAt = xenditStatus.paidAt || new Date();
        return await this.installmentPaymentService.save(row);
      }

      // Invoice lama masih PENDING: kembalikan link yang sama supaya user tidak
      // memegang dua link yang bisa dibayar dua kali untuk bulan yang sama.
      if (xenditStatus?.status === 'PENDING' && row.xendit_invoice_url) {
        return {
          blocked: true,
          existingInvoiceUrl: row.xendit_invoice_url,
          message:
            'Invoice bulan ini masih aktif. Lanjutkan pembayaran melalui link yang sudah ada.',
        };
      }

      // Sudah EXPIRED/FAILED atau belum pernah dibuat -> regenerasi invoice
      // baru agar user tetap bisa membayar.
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

  // ======================== MANUAL PAYMENT RE-UPLOAD ========================

  // Upload ulang bukti pembayaran manual untuk Full Payment & DP Installment.
  // Mengubah record yang sama (tidak membuat record baru) dan mengembalikan
  // statusnya ke `process` agar ditinjau ulang oleh super admin.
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
    // `approved` berarti pembayaran sudah lunas: manual berarti sudah diterima
    // super admin, Xendit berarti sudah dibayar. Dua-duanya tidak perlu bukti
    // lagi, dan membuka upload ulang hanya bisa membatalkan status yang sah.
    if (payment.process === 'approved') {
      throw new Error(
        'Pembayaran ini sudah lunas dan diterima. Bukti tidak perlu diunggah lagi.',
      );
    }

    // Bukti manual menggantikan kanal Xendit untuk payment ini, jadi invoice
    // yang masih hidup harus ditutup dulu supaya tidak bisa dibayar dua kali.
    await this.invoiceService.expireAndClearInvoice(payment.invoice);

    const previousFile = payment.file;
    payment.file = file;
    payment.process = 'process';
    const saved = await this.paymentRepository.save(payment);

    if (previousFile && previousFile !== file) {
      await this.deleteFile(previousFile);
    }

    return saved;
  }

  // Upload ulang bukti pembayaran manual untuk satu bulan cicilan.
  // Cicilan yang sudah lunas (approved) tidak boleh di-upload ulang.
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

    // Pembayaran cicilan harus berurutan.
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
      // Bukti manual untuk bulan ini menggantikan kanal Xendit, jadi invoice
      // lama yang masih hidup harus ditutup dan field-nya dikosongkan. Tanpa
      // ini user memegang link Xendit dan bukti manual sekaligus untuk bulan
      // yang sama, dan bisa membayar dua kali.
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
        await this.deleteFile(previousFile);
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

  // Get course by ID
  async findCourseById(courseId: string) {
    return this.courseRepository.findOneBy({ id: courseId });
  }
}
