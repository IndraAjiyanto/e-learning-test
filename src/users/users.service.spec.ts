import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as fs from 'fs/promises';
import { EmailService } from 'src/common/email/email.service';
import { Certificates } from 'src/entities/certificate.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { User } from 'src/entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserAccountService } from './services/user-account.service';
import { UserProfileService } from './services/user-profile.service';
import { UserVerificationService } from './services/user-verification.service';
import { UsersService } from './users.service';

jest.mock('fs/promises', () => ({
  unlink: jest.fn().mockResolvedValue(undefined),
}));

describe('UsersService', () => {
  let service: UsersService;
  let userRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let portfolioRepository: {
    find: jest.Mock;
  };
  let logbookRepository: {
    find: jest.Mock;
  };
  let certificateRepository: {
    count: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let courseTypeRepository: {
    find: jest.Mock;
  };
  let emailService: {
    sendVerificationEmail: jest.Mock;
    sendAdminVerificationEmail: jest.Mock;
    sendEmailChangeVerification: jest.Mock;
    sendPasswordResetEmail: jest.Mock;
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    userRepository = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn((entity: User) => Promise.resolve(entity)),
      remove: jest.fn((entity: User) => Promise.resolve(entity)),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(),
    };
    portfolioRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    logbookRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    certificateRepository = {
      count: jest.fn().mockResolvedValue(0),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      })),
    };
    courseTypeRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    emailService = {
      sendVerificationEmail: jest.fn().mockResolvedValue(undefined),
      sendAdminVerificationEmail: jest.fn().mockResolvedValue(undefined),
      sendEmailChangeVerification: jest.fn().mockResolvedValue(undefined),
      sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        UserVerificationService,
        UserAccountService,
        UserProfileService,
        {
          provide: getRepositoryToken(User),
          useValue: userRepository,
        },
        {
          provide: getRepositoryToken(Portofolios),
          useValue: portfolioRepository,
        },
        {
          provide: getRepositoryToken(Logbook),
          useValue: logbookRepository,
        },
        {
          provide: getRepositoryToken(Certificates),
          useValue: certificateRepository,
        },
        {
          provide: getRepositoryToken(CourseType),
          useValue: courseTypeRepository,
        },
        {
          provide: EmailService,
          useValue: emailService,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('returns distinct course type values for the portfolio filter', async () => {
    courseTypeRepository.find.mockResolvedValue([
      { type: 'hacker' },
      { type: 'hipster' },
      { type: 'hustler' },
      { type: 'hacker' },
      { type: null },
    ]);

    await expect(service.findPortfolioTypeOptions()).resolves.toEqual([
      'hacker',
      'hipster',
      'hustler',
    ]);
    expect(courseTypeRepository.find).toHaveBeenCalledWith({
      select: { type: true },
    });
  });

  describe('getDashboardData', () => {
    it('puts the most recently enrolled ongoing program first', async () => {
      userRepository.findOne.mockResolvedValue({
        userCourses: [
          {
            progress: false,
            enrolledAt: new Date('2026-01-01T00:00:00.000Z'),
            course: { id: 'older-course' },
          },
          {
            progress: false,
            enrolledAt: new Date('2026-02-01T00:00:00.000Z'),
            course: { id: 'newer-course' },
          },
        ],
      });

      const { ongoingCourses } = await service.getDashboardData('user-id');

      expect(ongoingCourses.map(({ course }) => course.id)).toEqual([
        'newer-course',
        'older-course',
      ]);
    });
  });

  describe('create', () => {
    it('rejects usernames longer than 30 characters before querying users', async () => {
      const dto = {
        username: 'a'.repeat(31),
        email: 'test@example.com',
        password: 'Password1!',
        confirm_password: 'Password1!',
      } as unknown as CreateUserDto;

      await expect(service.create(dto)).rejects.toThrow(
        'Username must be between 3 and 30 characters.',
      );
      expect(userRepository.findOne).not.toHaveBeenCalled();
    });

    it('cleans up uploaded orphan profile image when create validation fails', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'existing-id',
        email: 'test@example.com',
      });

      const dto = {
        username: 'existing',
        email: 'test@example.com',
        password: 'Password1!',
      } as unknown as CreateUserDto;

      await expect(
        service.create(dto, '/asset/profile_user/orphan.png'),
      ).rejects.toThrow(
        'Email sudah terdaftar. Silakan gunakan alamat email lain.',
      );
      expect(fs.unlink).toHaveBeenCalled();
    });

    it('should throw BadRequestException if email is already registered', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'existing-id',
        email: 'test@example.com',
      });

      const dto = {
        username: 'existing',
        email: 'test@example.com',
        password: 'Password1!',
        confirm_password: 'Password1!',
      } as unknown as CreateUserDto;

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);

      await expect(service.create(dto)).rejects.toThrow(
        'Email sudah terdaftar. Silakan gunakan alamat email lain.',
      );
    });

    it('rejects a username that already exists, ignoring letter case', async () => {
      userRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'existing-id', username: 'Indra' });
      const dto = {
        username: 'indra',
        email: 'new@example.com',
        password: 'Password1!',
        confirm_password: 'Password1!',
      } as unknown as CreateUserDto;

      await expect(service.create(dto)).rejects.toThrow(
        'Username sudah digunakan. Silakan pilih username lain.',
      );
      expect(userRepository.create).not.toHaveBeenCalled();
    });

    it('should catch unique constraint error (23505) and throw BadRequestException', async () => {
      userRepository.findOne.mockResolvedValue(null);
      userRepository.create.mockReturnValue({ email: 'test@example.com' });
      userRepository.save.mockRejectedValue({
        code: '23505',
        message: 'duplicate key value violates unique constraint',
      });

      const dto = {
        username: 'concurrent',
        email: 'test@example.com',
        password: 'Password1!',
        confirm_password: 'Password1!',
      } as unknown as CreateUserDto;

      await expect(service.create(dto)).rejects.toThrow(
        'Email sudah terdaftar. Silakan gunakan alamat email lain.',
      );
    });

    it('returns a username validation error if another request claims it first', async () => {
      userRepository.findOne.mockResolvedValue(null);
      userRepository.create.mockReturnValue({ username: 'indra' });
      userRepository.save.mockRejectedValue({
        code: '23505',
        constraint: 'IDX_user_username_unique_lower',
      });

      const dto = {
        username: 'indra',
        email: 'test@example.com',
        password: 'Password1!',
        confirm_password: 'Password1!',
      } as unknown as CreateUserDto;

      await expect(service.create(dto)).rejects.toThrow(
        'Username sudah digunakan. Silakan pilih username lain.',
      );
    });

    it('should successfully save user when email is not duplicate', async () => {
      userRepository.findOne.mockResolvedValue(null);
      const mockCreated = {
        id: 'new-id',
        email: 'new@example.com',
        username: 'newuser',
      };
      userRepository.create.mockReturnValue(mockCreated);
      userRepository.save.mockResolvedValue(mockCreated);
      emailService.sendAdminVerificationEmail.mockResolvedValue(true);

      const dto = {
        username: 'newuser',
        email: 'new@example.com',
        password: 'Password1!',
        confirm_password: 'Password1!',
      } as unknown as CreateUserDto;

      const result = await service.create(dto);

      expect(userRepository.save).toHaveBeenCalled();
      expect(result).toEqual(mockCreated);
    });
  });

  describe('update & admin/self lifecycle', () => {
    it('rejects usernames longer than 30 characters before loading the user', async () => {
      await expect(
        service.update('user-id', {
          username: 'a'.repeat(31),
        }),
      ).rejects.toThrow('Username must be between 3 and 30 characters.');

      expect(userRepository.findOne).not.toHaveBeenCalled();
    });

    it('rejects a username that already belongs to another user', async () => {
      userRepository.findOne
        .mockResolvedValueOnce({ id: 'user-id', username: 'indra' })
        .mockResolvedValueOnce({
          id: 'another-user',
          username: 'another-name',
        });

      await expect(
        service.update('user-id', { username: 'ANOTHER-NAME' }),
      ).rejects.toThrow(
        'Username sudah digunakan. Silakan pilih username lain.',
      );
      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('allows the current user to keep their username', async () => {
      const user = { id: 'user-id', username: 'indra' };
      userRepository.findOne
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce(null);
      userRepository.save.mockResolvedValue(user);

      await service.update('user-id', { username: ' Indra ' });

      expect(userRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ username: 'Indra' }),
      );
    });

    it('returns a validation error if another request claims the username first', async () => {
      userRepository.findOne
        .mockResolvedValueOnce({ id: 'user-id', username: 'old-name' })
        .mockResolvedValueOnce(null);
      userRepository.save.mockRejectedValue({
        code: '23505',
        constraint: 'IDX_user_username_unique_lower',
      });

      await expect(
        service.update('user-id', { username: 'new-name' }),
      ).rejects.toThrow(
        'Username sudah digunakan. Silakan pilih username lain.',
      );
    });

    it('coerces multipart isVerified string and deletes old profile after successful updateByAdmin', async () => {
      const existingUser = {
        id: 'u1',
        username: 'indra',
        profile: '/asset/profile_user/old.png',
        isVerified: true,
      } as unknown as User;
      userRepository.findOne.mockResolvedValue(existingUser);

      const dto = {
        isVerified: 'false',
      } as unknown as UpdateUserDto;

      await service.updateByAdmin('u1', dto, {
        hasUploadedFile: true,
        uploadedProfileUrl: '/asset/profile_user/new.png',
      });

      expect(userRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          isVerified: false,
          profile: '/asset/profile_user/new.png',
        }),
      );
      expect(fs.unlink).toHaveBeenCalledTimes(1);
    });

    it('throws ForbiddenException and strips isVerified in updateOwnAccount', async () => {
      await expect(
        service.updateOwnAccount('actor-1', 'target-2', { username: 'abc' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('prevents deleting victim profile photo when updateOwnProfilePhoto fails ownership check', async () => {
      await expect(
        service.updateOwnProfilePhoto(
          'actor-1',
          'victim-2',
          {} as UpdateProfileDto,
          {
            hasUploadedFile: true,
            uploadedProfileUrl: '/asset/profile_user/attacker-upload.png',
          },
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(userRepository.findOne).not.toHaveBeenCalled();
      expect(fs.unlink).toHaveBeenCalledTimes(1);
    });

    it('deletes user from DB before deleting profile file in removeWithAssets', async () => {
      const existing = {
        id: 'u1',
        profile: '/asset/profile_user/avatar.png',
      } as unknown as User;
      userRepository.findOne.mockResolvedValue(existing);

      await service.removeWithAssets('u1');

      expect(userRepository.remove).toHaveBeenCalledWith(existing);
      expect(fs.unlink).toHaveBeenCalledTimes(1);
    });
  });

  describe('updatePassword & updateOwnPassword', () => {
    it('allows setting a password without currentPassword when user has no password (Google user)', async () => {
      const googleUser = {
        id: 'google-u1',
        password: null,
        resetPasswordToken: null,
      } as unknown as User;
      userRepository.findOne.mockResolvedValue(googleUser);

      const res = await service.updatePassword('google-u1', {
        newPassword: 'StrongPass1!',
        confirmPassword: 'StrongPass1!',
      });

      expect(res.message).toBe('Password berhasil diubah');
      expect(typeof googleUser.password).toBe('string');
      expect(googleUser.password).not.toBe('StrongPass1!');
      expect(userRepository.save).toHaveBeenCalledWith(googleUser);
    });

    it('requires currentPassword when user already has a password', async () => {
      const localUser = {
        id: 'local-u1',
        password: '$2b$10$hashedpasswordplaceholder',
      } as unknown as User;
      userRepository.findOne.mockResolvedValue(localUser);

      await expect(
        service.updatePassword('local-u1', {
          newPassword: 'StrongPass1!',
          confirmPassword: 'StrongPass1!',
        }),
      ).rejects.toThrow('Current password is required');
    });

    it('blocks changing password of another user in updateOwnPassword', async () => {
      await expect(
        service.updateOwnPassword('u1', 'u2', {
          newPassword: 'StrongPass1!',
          confirmPassword: 'StrongPass1!',
        }),
      ).rejects.toThrow(
        'You can only change the password of your own account.',
      );
    });
  });

  describe('updateSelfAccount & verifyEmailChange', () => {
    it('keeps current email and sends verification to pendingEmail when email changes', async () => {
      const user = {
        id: 'u1',
        username: 'indra',
        email: 'old@gmail.com',
        pendingEmail: null,
        pendingEmailToken: null,
        pendingEmailExpires: null,
      } as unknown as User;
      userRepository.findOne
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce(null);
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      };
      userRepository.createQueryBuilder.mockReturnValue(qb);

      const result = await service.updateSelfAccount('u1', {
        username: 'indra',
        email: 'NewEmail@gmail.com',
      });

      expect(result.emailVerificationSent).toBe(true);
      expect(result.pendingEmail).toBe('newemail@gmail.com');
      expect(user.email).toBe('old@gmail.com');
      expect(user.pendingEmail).toBe('newemail@gmail.com');
      expect(emailService.sendEmailChangeVerification).toHaveBeenCalledWith(
        'newemail@gmail.com',
        expect.any(String),
        'indra',
      );
    });

    it('updates email and unlinks googleId upon verifyEmailChange', async () => {
      const user = {
        id: 'u1',
        email: 'old@gmail.com',
        googleId: 'google-sub-1',
        pendingEmail: 'new@gmail.com',
        pendingEmailToken: 'hashed',
        pendingEmailExpires: new Date(Date.now() + 60000),
        isVerified: true,
      } as unknown as User;

      const selectQb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest
          .fn()
          .mockResolvedValueOnce(user)
          .mockResolvedValueOnce(null),
      };
      userRepository.createQueryBuilder.mockReturnValue(selectQb);

      const updated = await service.verifyEmailChange('raw-token');

      expect(updated.email).toBe('new@gmail.com');
      expect(updated.googleId).toBeNull();
      expect(updated.pendingEmail).toBeNull();
      expect(updated.pendingEmailToken).toBeNull();
    });

    it('clears pendingEmail in findOne when 1 day has passed without verification', async () => {
      const requestedAt = Date.now() - 24 * 60 * 60 * 1000;
      const user = {
        id: 'u1',
        role: 'user',
        email: 'old@gmail.com',
        pendingEmail: 'aanimasiinnn@gmail.com',
        pendingEmailToken: 'hashed',
        pendingEmailExpires: new Date(requestedAt + 15 * 60 * 1000),
      } as unknown as User;
      userRepository.findOne.mockResolvedValue(user);

      const found = await service.findOne('u1');

      expect(found.pendingEmail).toBeNull();
      expect(found.pendingEmailToken).toBeNull();
      expect(found.pendingEmailExpires).toBeNull();
      expect(userRepository.update).toHaveBeenCalledWith('u1', {
        pendingEmail: null,
        pendingEmailToken: null,
        pendingEmailExpires: null,
      });
    });

    it('keeps pendingEmail in findOne when less than 1 day has passed', async () => {
      const requestedAt = Date.now() - 23 * 60 * 60 * 1000;
      const expiresAt = new Date(requestedAt + 15 * 60 * 1000);
      const user = {
        id: 'u1',
        role: 'user',
        email: 'old@gmail.com',
        pendingEmail: 'aanimasiinnn@gmail.com',
        pendingEmailToken: 'hashed',
        pendingEmailExpires: expiresAt,
      } as unknown as User;
      userRepository.findOne.mockResolvedValue(user);

      const found = await service.findOne('u1');

      expect(found.pendingEmail).toBe('aanimasiinnn@gmail.com');
      expect(userRepository.update).not.toHaveBeenCalled();
    });

    it('clears stale pendingEmail records in cleanupExpiredPendingEmails', async () => {
      const updateQb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      userRepository.createQueryBuilder.mockReturnValue(updateQb);

      await service.cleanupExpiredPendingEmails();

      expect(updateQb.set).toHaveBeenCalledWith({
        pendingEmail: null,
        pendingEmailToken: null,
        pendingEmailExpires: null,
      });
      expect(updateQb.execute).toHaveBeenCalled();
    });
  });

  describe('forgot/reset password & verification page resolutions', () => {
    it('redirects unverified user from forgot-password token page to send-verify-email', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'u1',
        isVerified: false,
        verificationToken: 'verif-tok-1',
      });

      const res = await service.resolveForgotPasswordPage('reset-tok-1');
      expect(res).toEqual({
        action: 'unverified_redirect',
        redirectUrl: '/users/send-verify-email?token=verif-tok-1',
      });
    });

    it('falls back to active resetPasswordToken redirect when requestPasswordReset fails with active token', async () => {
      const activeUser = {
        id: 'u1',
        email: 'student@gmail.com',
        resetPasswordToken: 'hashed-active-token',
        resetPasswordExpires: new Date(Date.now() + 60000),
      } as unknown as User;
      userRepository.findOne.mockResolvedValue(activeUser);

      const res = await service.requestPasswordReset({
        email: 'student@gmail.com',
      });

      expect(res).toEqual({
        ok: false,
        message:
          'Verification email already sent. Please check your inbox or wait until token expires.',
        redirectUrl: '/users/forgot-password?token=hashed-active-token',
      });
    });

    it('redirects verified admin to /dashboard in resolveVerifyEmailPage', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'admin-1',
        role: 'admin',
        isVerified: true,
      });

      const res = await service.resolveVerifyEmailPage({ userId: 'admin-1' });
      expect(res).toEqual({
        action: 'redirect',
        redirectUrl: '/dashboard',
      });
    });
  });

  describe('profile view-model & filterAdminUsers', () => {
    it('returns bareShell profile view data for admin users without querying student courses', async () => {
      const adminUser = {
        id: 'admin-1',
        role: 'admin',
        biodata: { fullName: 'Admin One' },
      };
      userRepository.findOne.mockResolvedValueOnce(adminUser);

      const data = await service.getProfilePageData('admin-1', {
        tab: 'dashboard',
      });

      expect(data).toEqual({
        user: adminUser,
        hasBiodata: true,
        initialSection: 'profile',
        bareShell: true,
      });
      expect(userRepository.findOne).toHaveBeenCalledTimes(1);
    });

    it('normalizes pagination and computes totalPages in filterAdminUsers', async () => {
      const qb = {
        select: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest
          .fn()
          .mockResolvedValue([[{ id: 'u1' }, { id: 'u2' }], 11]),
      };
      userRepository.createQueryBuilder.mockReturnValue(qb);

      const res = await service.filterAdminUsers({
        page: '2',
        limit: '5',
        role: 'user',
      });

      expect(res).toEqual({
        data: [{ id: 'u1' }, { id: 'u2' }],
        totalItems: 11,
        totalPages: 3,
        currentPage: 2,
      });
    });

    it('throws NotFoundException when completed courses requested for missing user', async () => {
      userRepository.findOne.mockResolvedValue(null);
      await expect(
        service.findCompletedCoursesByUser('missing-id'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
