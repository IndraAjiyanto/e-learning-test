import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as fs from 'fs/promises';
import { NotificationService } from 'src/common/notification/notification.service';
import { Course } from 'src/entities/course.entity';
import { Payment } from 'src/entities/payment.entity';
import { Registration } from 'src/entities/registration.entity';
import { User } from 'src/entities/user.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { InvoiceService } from 'src/invoice/invoice.service';
import { CreateRegistrationsDto } from './dto/create-registrations.dto';
import { RegistrationsService } from './registrations.service';
import { RegistrationMediaService } from './services/registration-media.service';
import { RegistrationMutationService } from './services/registration-mutation.service';
import { RegistrationQueryService } from './services/registration-query.service';

jest.mock('fs/promises', () => ({
  unlink: jest.fn(),
}));

describe('RegistrationsService', () => {
  let service: RegistrationsService;
  let registrationRepo: ReturnType<typeof createMockRepo>;
  let courseRepo: ReturnType<typeof createMockRepo>;
  let userRepo: ReturnType<typeof createMockRepo>;
  let userCourseRepo: ReturnType<typeof createMockRepo>;
  let paymentRepo: ReturnType<typeof createMockRepo>;
  let invoiceService: {
    createInvoiceForRegistration: jest.Mock;
    generateInvoiceNumber: jest.Mock;
    saveInvoice: jest.Mock;
  };
  let notificationService: {
    notifySuperAdminNewEnrollment: jest.Mock;
  };

  const createMockRepo = () => ({
    find: jest.fn(),
    findOne: jest.fn(),
    count: jest.fn(),
    create: jest.fn((v: unknown) => v),
    save: jest.fn((v: unknown) => Promise.resolve(v)),
    remove: jest.fn((v: unknown) => Promise.resolve(v)),
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    registrationRepo = createMockRepo();
    courseRepo = createMockRepo();
    userRepo = createMockRepo();
    userCourseRepo = createMockRepo();
    paymentRepo = createMockRepo();
    invoiceService = {
      createInvoiceForRegistration: jest.fn(),
      generateInvoiceNumber: jest.fn(),
      saveInvoice: jest.fn(),
    };
    notificationService = {
      notifySuperAdminNewEnrollment: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RegistrationsService,
        RegistrationQueryService,
        RegistrationMutationService,
        RegistrationMediaService,
        {
          provide: getRepositoryToken(Registration),
          useValue: registrationRepo,
        },
        {
          provide: getRepositoryToken(Course),
          useValue: courseRepo,
        },
        {
          provide: getRepositoryToken(User),
          useValue: userRepo,
        },
        {
          provide: getRepositoryToken(UserCourse),
          useValue: userCourseRepo,
        },
        {
          provide: getRepositoryToken(Payment),
          useValue: paymentRepo,
        },
        {
          provide: InvoiceService,
          useValue: invoiceService,
        },
        {
          provide: NotificationService,
          useValue: notificationService,
        },
      ],
    }).compile();

    service = module.get<RegistrationsService>(RegistrationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('deleteFile', () => {
    it('deletes file inside public directory and ignores path traversal', async () => {
      await service.deleteFile('/uploads/registration/proof.png');
      expect(fs.unlink).toHaveBeenCalledTimes(1);

      (fs.unlink as jest.Mock).mockClear();
      await service.deleteFile('../../secret.env');
      expect(fs.unlink).not.toHaveBeenCalled();

      await service.deleteFile('');
      expect(fs.unlink).not.toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when registration does not exist', async () => {
      registrationRepo.findOne.mockResolvedValue(null);
      await expect(service.findOne('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('checkQuota', () => {
    it('throws BadRequestException when pending + enrolled >= quota', async () => {
      registrationRepo.count.mockResolvedValue(2);
      userCourseRepo.count.mockResolvedValue(8);

      await expect(
        service.checkQuota('course-1', {
          id: 'course-1',
          quota: 10,
          checkPaid: false,
        } as Course),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('submitRegistration', () => {
    const baseDto = {
      user_no: '081234567890',
    } as CreateRegistrationsDto;

    it('cleans up uploaded file and returns invalid_phone for bad phone number', async () => {
      const result = await service.submitRegistration(
        'u-1',
        'c-1',
        { user_no: '12345' } as CreateRegistrationsDto,
        {
          uploadedImageUrls: ['/uploads/registration/orphan.png'],
          user_no: '12345',
        },
      );

      expect(result.status).toBe('invalid_phone');
      expect(fs.unlink).toHaveBeenCalledTimes(1);
    });

    it('cleans up uploaded file and returns already_registered when duplicate', async () => {
      userRepo.findOne.mockResolvedValue({ id: 'u-1', username: 'user1' });
      courseRepo.findOne.mockResolvedValue({ id: 'c-1', name: 'Bootcamp' });
      registrationRepo.find.mockResolvedValue([{ id: 'reg-existing' }]);

      const result = await service.submitRegistration('u-1', 'c-1', baseDto, {
        uploadedImageUrls: ['/uploads/registration/dup.png'],
        user_no: '081234567890',
      });

      expect(result).toEqual({
        status: 'already_registered',
        jsonMessage: 'You have already registered for this program',
        flashMessage: 'you have already registered for this program',
        redirectUrl: '/users/profile?tab=history-payment#pendaftaran',
      });
      expect(fs.unlink).toHaveBeenCalledTimes(1);
    });

    it('cleans up uploaded file and returns not_found when user or course missing', async () => {
      userRepo.findOne.mockResolvedValue(null);
      courseRepo.findOne.mockResolvedValue({ id: 'c-1' });

      const result = await service.submitRegistration('u-1', 'c-1', baseDto, {
        uploadedImageUrls: ['/uploads/registration/missing.png'],
        user_no: '081234567890',
      });

      expect(result).toEqual({
        status: 'not_found',
        jsonMessage: 'Registration failed. User or course not found.',
        flashMessage: 'Registration failed',
        redirectUrl: '/users/profile?tab=history-payment#pendaftaran',
      });
      expect(fs.unlink).toHaveBeenCalledTimes(1);
    });

    it('creates payment, invoice, registration, enrolls user, and returns ok', async () => {
      const user = {
        id: 'u-1',
        username: 'andi',
        email: 'andi@example.com',
        biodata: { fullName: 'Andi Wijaya', no: '081234567890' },
      };
      const course = { id: 'c-1', name: 'NestJS Bootcamp', quota: 20 };

      userRepo.findOne.mockResolvedValue(user);
      courseRepo.findOne.mockResolvedValue(course);
      registrationRepo.find.mockResolvedValue([]);
      registrationRepo.count.mockResolvedValue(0);
      userCourseRepo.count.mockResolvedValue(1);
      userCourseRepo.findOne.mockResolvedValue(null);
      invoiceService.generateInvoiceNumber.mockResolvedValue(
        'WSA-KA.001/KW/XII/2026',
      );
      invoiceService.createInvoiceForRegistration.mockResolvedValue({
        invoice_number: 'WSA-KA.001/KW/XII/2026',
      });

      const result = await service.submitRegistration('u-1', 'c-1', baseDto, {
        uploadedImageUrls: ['/uploads/registration/valid.png'],
        user_fullname: 'Andi Wijaya',
        user_email: 'andi@example.com',
        user_no: '+6281234567890',
        current_status: 'Employee',
        referal_source: 'Instagram',
        attend_program: 'true',
      });

      expect(result).toEqual({
        status: 'ok',
        message:
          'Registration successful! You are now enrolled in the program.',
        redirectUrl: '/users/profile?tab=dashboard',
      });
      expect(paymentRepo.save).toHaveBeenCalledTimes(1);
      expect(registrationRepo.save).toHaveBeenCalledTimes(1);
      expect(userCourseRepo.save).toHaveBeenCalledTimes(1);
      expect(
        notificationService.notifySuperAdminNewEnrollment,
      ).toHaveBeenCalledTimes(1);
      expect(fs.unlink).not.toHaveBeenCalled();
    });

    it('cleans up uploaded file and returns error when quota check throws', async () => {
      userRepo.findOne.mockResolvedValue({ id: 'u-1' });
      courseRepo.findOne.mockResolvedValue({
        id: 'c-1',
        quota: 5,
        checkPaid: false,
      });
      registrationRepo.find.mockResolvedValue([]);
      registrationRepo.count.mockResolvedValue(1);
      userCourseRepo.count.mockResolvedValue(4);

      const result = await service.submitRegistration('u-1', 'c-1', baseDto, {
        uploadedImageUrls: ['/uploads/registration/quota.png'],
        user_no: '081234567890',
      });

      expect(result).toEqual({
        status: 'error',
        message: 'Kuota peserta untuk program ini sudah penuh',
        redirectUrl: '/users/profile?tab=history-payment#pendaftaran',
      });
      expect(fs.unlink).toHaveBeenCalledTimes(1);
    });
  });

  describe('updateProcessStatus', () => {
    it('returns not_found when registration does not exist', async () => {
      registrationRepo.findOne.mockResolvedValue(null);

      const result = await service.updateProcessStatus(
        'reg-missing',
        'approved',
        {},
      );

      expect(result).toEqual({
        status: 'not_found',
        message: 'Registration not found',
        redirectUrl: '/program',
      });
    });

    it('returns quota_full when approving a full course', async () => {
      registrationRepo.findOne.mockResolvedValue({
        id: 'reg-1',
        file: '/uploads/registration/a.png',
        user: { id: 'u-1' },
        course: { id: 'c-1', quota: 10 },
      });
      userCourseRepo.count.mockResolvedValue(10);

      const result = await service.updateProcessStatus('reg-1', 'acc', {});

      expect(result).toEqual({
        status: 'quota_full',
        message:
          'Program sudah mencapai kapasitas maksimal (10 siswa). Pendaftaran tidak dapat disetujui.',
        redirectUrl: '/program/detail/program/admin/c-1',
      });
      expect(registrationRepo.save).not.toHaveBeenCalled();
    });

    it('approves registration, syncs payment & invoice, and enrolls user', async () => {
      const invoice = { status: 'pending', paid_at: undefined as unknown };
      const payment = { process: 'process', invoice };
      registrationRepo.findOne.mockResolvedValue({
        id: 'reg-1',
        file: '/uploads/registration/a.png',
        user: { id: 'u-1' },
        course: { id: 'c-1', quota: 10 },
        payment,
      });
      userCourseRepo.count.mockResolvedValue(2);
      userRepo.findOne.mockResolvedValue({ id: 'u-1' });
      courseRepo.findOne.mockResolvedValue({ id: 'c-1', quota: 10 });
      userCourseRepo.findOne.mockResolvedValue(null);

      const result = await service.updateProcessStatus('reg-1', 'approved', {});

      expect(result).toEqual({
        status: 'ok',
        message: 'Process successfully changed to approved',
        redirectUrl: '/program/detail/program/admin/c-1',
      });
      expect(payment.process).toBe('approved');
      expect(invoice.status).toBe('paid');
      expect(invoiceService.saveInvoice).toHaveBeenCalledWith(invoice);
      expect(paymentRepo.save).toHaveBeenCalledWith(payment);
      expect(userCourseRepo.save).toHaveBeenCalledTimes(1);
    });

    it('rejects registration, expires invoice, and removes enrollment', async () => {
      const invoice = { status: 'paid' };
      const payment = { process: 'approved', invoice };
      const enrollment = { id: 'uc-1' };
      registrationRepo.findOne.mockResolvedValue({
        id: 'reg-1',
        file: '/uploads/registration/a.png',
        user: { id: 'u-1' },
        course: { id: 'c-1' },
        payment,
      });
      userRepo.findOne.mockResolvedValue({ id: 'u-1' });
      courseRepo.findOne.mockResolvedValue({ id: 'c-1' });
      userCourseRepo.findOne.mockResolvedValue(enrollment);

      const result = await service.updateProcessStatus('reg-1', 'rejected', {});

      expect(result).toEqual({
        status: 'ok',
        message: 'Process successfully changed to rejected',
        redirectUrl: '/program/detail/program/admin/c-1',
      });
      expect(payment.process).toBe('rejected');
      expect(invoice.status).toBe('expired');
      expect(userCourseRepo.remove).toHaveBeenCalledWith(enrollment);
    });

    it('returns ignored for unrecognized processStatus', async () => {
      registrationRepo.findOne.mockResolvedValue({
        id: 'reg-1',
        user: { id: 'u-1' },
        course: { id: 'c-1' },
      });

      const result = await service.updateProcessStatus('reg-1', 'unknown', {});
      expect(result).toEqual({ status: 'ignored' });
    });

    it('returns error with admin course redirectUrl when save fails', async () => {
      registrationRepo.findOne.mockResolvedValue({
        id: 'reg-1',
        file: '/uploads/registration/a.png',
        user: { id: 'u-1' },
        course: { id: 'c-1' },
      });
      registrationRepo.save.mockRejectedValue(new Error('DB write failed'));

      const result = await service.updateProcessStatus('reg-1', 'rejected', {});

      expect(result).toEqual({
        status: 'error',
        message: 'DB write failed',
        redirectUrl: '/program/detail/program/admin/c-1',
      });
    });
  });
});
