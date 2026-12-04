import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from 'src/entities/user.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Certificates } from 'src/entities/certificate.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { EmailService } from 'src/common/email/email.service';
import { BadRequestException } from '@nestjs/common';

describe('UsersService', () => {
  let service: UsersService;
  let userRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let certificateRepository: {
    count: jest.Mock;
  };
  let courseTypeRepository: {
    find: jest.Mock;
  };
  let emailService: {
    sendAdminVerificationEmail: jest.Mock;
    sendEmailChangeVerification: jest.Mock;
  };

  beforeEach(async () => {
    userRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn((entity: User) => Promise.resolve(entity)),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(),
    };
    certificateRepository = {
      count: jest.fn().mockResolvedValue(0),
    };
    courseTypeRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    emailService = {
      sendAdminVerificationEmail: jest.fn(),
      sendEmailChangeVerification: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getRepositoryToken(User),
          useValue: userRepository,
        },
        {
          provide: getRepositoryToken(Portofolios),
          useValue: {},
        },
        {
          provide: getRepositoryToken(Logbook),
          useValue: {},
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
      } as unknown as import('./dto/create-user.dto').CreateUserDto;

      await expect(service.create(dto)).rejects.toThrow(
        'Username must be between 3 and 30 characters.',
      );
      expect(userRepository.findOne).not.toHaveBeenCalled();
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
      } as unknown as import('./dto/create-user.dto').CreateUserDto;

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
      } as unknown as import('./dto/create-user.dto').CreateUserDto;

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
      } as unknown as import('./dto/create-user.dto').CreateUserDto;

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
      } as unknown as import('./dto/create-user.dto').CreateUserDto;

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
      } as unknown as import('./dto/create-user.dto').CreateUserDto;

      const result = await service.create(dto);

      expect(userRepository.save).toHaveBeenCalled();
      expect(result).toEqual(mockCreated);
    });
  });

  describe('update', () => {
    it('rejects usernames longer than 30 characters before loading the user', async () => {
      await expect(
        service.update('user-id', {
          username: 'a'.repeat(31),
        }),
      ).rejects.toThrow('Username must be between 3 and 30 characters.');

      expect(userRepository.findOne).not.toHaveBeenCalled();
    });

    it("rejects a username that already belongs to another user", async () => {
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

    it("allows the current user to keep their username", async () => {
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
  });

  describe('updatePassword', () => {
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
});
