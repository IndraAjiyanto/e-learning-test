import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { isValidIndonesianPhone } from 'src/common/helpers/wa.helper';
import { NotificationService } from 'src/common/notification/notification.service';
import { Course } from 'src/entities/course.entity';
import { Payment, currentStatus } from 'src/entities/payment.entity';
import { Registration } from 'src/entities/registration.entity';
import { User } from 'src/entities/user.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { InvoiceService } from 'src/invoice/invoice.service';
import { CreateRegistrationsDto } from '../dto/create-registrations.dto';
import { UpdateRegistrationsDto } from '../dto/update-registrations.dto';
import {
  INVALID_REGISTRATION_PHONE_MESSAGE,
  REGISTRATION_DASHBOARD_REDIRECT_URL,
  REGISTRATION_FALLBACK_REDIRECT_URL,
  REGISTRATION_HISTORY_REDIRECT_URL,
  buildAdminProgramDetailUrl,
  buildQuotaFullMessage,
  buildRegistrationCreatePayload,
  buildRegistrationProcessUpdatePayload,
  extractRawRegistrationPhone,
  extractRegistrationErrorMessage,
  extractUploadedRegistrationFile,
  resolveNormalizedStudentPhone,
  resolveStudentDisplayName,
  resolveTargetProcessStatus,
} from '../mappers/registration.mapper';
import {
  RegistrationSubmitBody,
  SubmitRegistrationResult,
  UpdateRegistrationProcessResult,
} from '../registrations.types';
import { RegistrationMediaService } from './registration-media.service';
import { RegistrationQueryService } from './registration-query.service';

@Injectable()
export class RegistrationMutationService {
  private readonly logger = new Logger(RegistrationMutationService.name);

  constructor(
    @InjectRepository(Registration)
    private readonly registrationRepository: Repository<Registration>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    private readonly invoiceService: InvoiceService,
    private readonly notificationService: NotificationService,
    private readonly queryService: RegistrationQueryService,
    private readonly mediaService: RegistrationMediaService,
  ) {}

  async create(createRegistrationDto: CreateRegistrationsDto) {
    const [user, course] = await Promise.all([
      this.userRepository.findOne({
        where: { id: createRegistrationDto.userId },
        relations: ['biodata'],
      }),
      this.courseRepository.findOne({
        where: { id: createRegistrationDto.courseId },
        relations: ['category'],
      }),
    ]);

    if (!user || !course) {
      return;
    }

    const check = await this.queryService.checkRegistration(
      createRegistrationDto.userId,
      createRegistrationDto.courseId,
    );
    if (check === false) {
      return false;
    }

    // Pengecekan kapasitas / kuota program
    await this.queryService.checkQuota(createRegistrationDto.courseId, course);

    const biodata = user.biodata as { fullName?: string; no?: string } | null;
    const studentName = resolveStudentDisplayName(
      createRegistrationDto.user_fullname,
      biodata?.fullName,
      user.username,
    );
    const normalizedPhone = resolveNormalizedStudentPhone(
      createRegistrationDto.user_no,
      biodata?.no,
    );

    // 1. Generate nomor faktur resmi format WSA-KA.xxx/KW/{Bulan}/{Tahun}
    const invoiceNumber = await this.invoiceService.generateInvoiceNumber();

    // 2. Buat record Payment untuk menghubungkan registrasi dengan sistem pembayaran
    const payment = this.paymentRepository.create({
      no: invoiceNumber,
      user,
      course,
      file: createRegistrationDto.file || undefined,
      process: createRegistrationDto.process || 'approved',
      user_fullname: studentName,
      user_email: createRegistrationDto.user_email || user.email,
      user_no: normalizedPhone,
      current_status:
        (createRegistrationDto.current_status as currentStatus) || undefined,
      referalSource: createRegistrationDto.referal_source || undefined,
      attend_program: Boolean(createRegistrationDto.attend_program),
    });
    const savedPayment = await this.paymentRepository.save(payment);

    // 3. Generate Invoice resmi melalui InvoiceService
    const invoice = await this.invoiceService.createInvoiceForRegistration(
      savedPayment,
      course,
      user,
      createRegistrationDto,
    );
    const finalInvoiceNumber = invoice.invoice_number || invoiceNumber;

    // 4. Simpan record Registration dengan nomor invoice dan relasi payment
    const registration = this.registrationRepository.create({
      ...createRegistrationDto,
      user_no: normalizedPhone,
      no: finalInvoiceNumber,
      payment: savedPayment,
      user,
      course,
    });
    const savedRegistration =
      await this.registrationRepository.save(registration);

    // Kirim notifikasi email ke super_admin
    this.notificationService
      .notifySuperAdminNewEnrollment({
        studentName,
        studentEmail: createRegistrationDto.user_email || user.email,
        studentPhone: createRegistrationDto.user_no || biodata?.no || undefined,
        courseName: course.name,
        courseId: course.id,
        paymentType: 'registration',
        invoiceNo: finalInvoiceNumber,
        amount: 0,
        registeredAt: new Date(),
      })
      .catch(() => undefined);

    return savedRegistration;
  }

  async addUserToCourse(userId: string, courseId: string) {
    const [user, course, alreadyJoined] = await Promise.all([
      this.userRepository.findOne({
        where: { id: userId },
        relations: ['userCourses', 'userCourses.course'],
      }),
      this.courseRepository.findOne({
        where: { id: courseId },
        relations: ['userCourses', 'userCourses.user'],
      }),
      this.userCourseRepository.findOne({
        where: { user: { id: userId }, course: { id: courseId } },
      }),
    ]);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!course) {
      throw new NotFoundException('Program not found');
    }

    if (alreadyJoined) {
      throw new BadRequestException('User already joined the program');
    }

    if (
      course.quota !== null &&
      course.quota !== undefined &&
      course.quota > 0
    ) {
      const enrolledCount =
        await this.queryService.countEnrolledStudents(courseId);
      if (enrolledCount >= course.quota) {
        throw new BadRequestException(
          'Kuota peserta untuk program ini sudah penuh',
        );
      }
    }

    const userCourses = this.userCourseRepository.create({
      progress: false,
      user,
      course,
    });

    return await this.userCourseRepository.save(userCourses);
  }

  async removeCourseUser(
    userId: string,
    courseId: string,
  ): Promise<UserCourse> {
    const [user, course, userCourse] = await Promise.all([
      this.userRepository.findOne({
        where: { id: userId },
      }),
      this.courseRepository.findOne({
        where: { id: courseId },
      }),
      this.userCourseRepository.findOne({
        where: { user: { id: userId }, course: { id: courseId } },
      }),
    ]);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!course) {
      throw new NotFoundException('Program not found');
    }

    if (!userCourse) {
      throw new BadRequestException('User is not enrolled in this program');
    }

    return await this.userCourseRepository.remove(userCourse);
  }

  async update(
    registrationId: string,
    updateRegistrationDto: UpdateRegistrationsDto,
  ) {
    const registration = await this.queryService.findOne(registrationId);
    if (!registration) {
      return;
    }
    return await this.applyRegistrationUpdate(
      registration,
      updateRegistrationDto,
    );
  }

  async submitRegistration(
    userId: string,
    courseId: string,
    createRegistrationDto: CreateRegistrationsDto,
    body?: RegistrationSubmitBody,
  ): Promise<SubmitRegistrationResult> {
    const uploadedFile = extractUploadedRegistrationFile(body);

    try {
      const rawUserNo = extractRawRegistrationPhone(
        body,
        createRegistrationDto,
      );
      if (!isValidIndonesianPhone(rawUserNo)) {
        await this.mediaService.deleteFile(uploadedFile);
        return {
          status: 'invalid_phone',
          message: INVALID_REGISTRATION_PHONE_MESSAGE,
        };
      }

      const payload = buildRegistrationCreatePayload(
        userId,
        courseId,
        createRegistrationDto,
        body,
      );
      const registration = await this.create(payload);

      if (registration === false) {
        await this.mediaService.deleteFile(uploadedFile);
        return {
          status: 'already_registered',
          jsonMessage: 'You have already registered for this program',
          flashMessage: 'you have already registered for this program',
          redirectUrl: REGISTRATION_HISTORY_REDIRECT_URL,
        };
      }

      if (!registration) {
        await this.mediaService.deleteFile(uploadedFile);
        return {
          status: 'not_found',
          jsonMessage: 'Registration failed. User or course not found.',
          flashMessage: 'Registration failed',
          redirectUrl: REGISTRATION_HISTORY_REDIRECT_URL,
        };
      }

      try {
        await this.addUserToCourse(userId, courseId);
      } catch {
        // ignore if already enrolled or quota reached right after create
      }

      return {
        status: 'ok',
        message:
          'Registration successful! You are now enrolled in the program.',
        redirectUrl: REGISTRATION_DASHBOARD_REDIRECT_URL,
      };
    } catch (error: unknown) {
      await this.mediaService.deleteFile(uploadedFile);
      const message = extractRegistrationErrorMessage(
        error,
        'Registration failed',
      );
      this.logger.error(`[Registration] Error: ${message}`);
      return {
        status: 'error',
        message,
        redirectUrl: REGISTRATION_HISTORY_REDIRECT_URL,
      };
    }
  }

  async updateProcessStatus(
    registrationId: string,
    processStatus: string,
    updateRegistrationDto: UpdateRegistrationsDto,
  ): Promise<UpdateRegistrationProcessResult> {
    let courseId: string | undefined;

    try {
      const registration =
        await this.queryService.findOneOrNull(registrationId);
      if (!registration) {
        return {
          status: 'not_found',
          message: 'Registration not found',
          redirectUrl: REGISTRATION_FALLBACK_REDIRECT_URL,
        };
      }

      const userId = registration.user?.id;
      courseId = registration.course?.id;
      const targetStatus = resolveTargetProcessStatus(processStatus);

      if (!targetStatus) {
        return { status: 'ignored' };
      }

      if (targetStatus === 'approved') {
        const course = registration.course;
        if (courseId && course?.quota && course.quota > 0) {
          const enrolledCount =
            await this.queryService.countEnrolledStudents(courseId);
          if (enrolledCount >= course.quota) {
            return {
              status: 'quota_full',
              message: buildQuotaFullMessage(course.quota),
              redirectUrl: buildAdminProgramDetailUrl(courseId),
            };
          }
        }

        const payload = buildRegistrationProcessUpdatePayload(
          registration,
          updateRegistrationDto,
          'approved',
        );
        await this.applyRegistrationUpdate(registration, payload);

        if (userId && courseId) {
          try {
            await this.addUserToCourse(userId, courseId);
          } catch {
            // ignore
          }
        }

        return {
          status: 'ok',
          message: 'Process successfully changed to approved',
          redirectUrl: buildAdminProgramDetailUrl(courseId),
        };
      }

      const payload = buildRegistrationProcessUpdatePayload(
        registration,
        updateRegistrationDto,
        'rejected',
      );
      await this.applyRegistrationUpdate(registration, payload);

      if (userId && courseId) {
        try {
          await this.removeCourseUser(userId, courseId);
        } catch {
          // ignore
        }
      }

      return {
        status: 'ok',
        message: 'Process successfully changed to rejected',
        redirectUrl: buildAdminProgramDetailUrl(courseId),
      };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractRegistrationErrorMessage(
          error,
          'Failed to update process',
        ),
        redirectUrl: buildAdminProgramDetailUrl(courseId),
      };
    }
  }

  private async applyRegistrationUpdate(
    registration: Registration,
    updateRegistrationDto: UpdateRegistrationsDto,
  ) {
    Object.assign(registration, updateRegistrationDto);
    const saved = await this.registrationRepository.save(registration);

    // Sinkronisasi status payment dan invoice terkait jika ada
    if (registration.payment && updateRegistrationDto.process) {
      registration.payment.process = updateRegistrationDto.process;
      if (registration.payment.invoice) {
        if (updateRegistrationDto.process === 'approved') {
          registration.payment.invoice.status = 'paid';
          registration.payment.invoice.paid_at = new Date();
        } else if (updateRegistrationDto.process === 'rejected') {
          registration.payment.invoice.status = 'expired';
        }
        await this.invoiceService.saveInvoice(registration.payment.invoice);
      }
      await this.paymentRepository.save(registration.payment);
    }

    return saved;
  }
}
