jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_5_MINUTES: '*/5 * * * *' },
}));

import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EmailService } from 'src/common/email/email.service';
import { CoursesService } from 'src/courses/courses.service';
import { User } from 'src/entities/user.entity';
import { UserActivityService } from 'src/user_activity/user-activity.service';
import { UsersService } from 'src/users/users.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let userService: {
    findByEmail: jest.Mock;
    assertUsernameAvailable: jest.Mock;
  };
  let userActivityService: {
    markActive: jest.Mock;
    markInactive: jest.Mock;
  };
  let coursesService: {
    findOne: jest.Mock;
    findAllLaunch: jest.Mock;
  };
  let userRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  beforeEach(async () => {
    userService = {
      findByEmail: jest.fn(),
      assertUsernameAvailable: jest.fn().mockResolvedValue(undefined),
    };
    userActivityService = {
      markActive: jest.fn().mockResolvedValue(undefined),
      markInactive: jest.fn().mockResolvedValue(undefined),
    };
    coursesService = {
      findOne: jest.fn(),
      findAllLaunch: jest.fn(),
    };
    userRepository = {
      findOne: jest.fn(),
      create: jest.fn((data: Partial<User>) => data as User),
      save: jest.fn((entity: User) => Promise.resolve(entity)),
      createQueryBuilder: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: userService },
        { provide: CoursesService, useValue: coursesService },
        {
          provide: EmailService,
          useValue: { sendVerificationEmail: jest.fn() },
        },
        { provide: UserActivityService, useValue: userActivityService },
        { provide: getRepositoryToken(User), useValue: userRepository },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('validateUser', () => {
    it('throws a clear message when logging in with password on a Google-only account', async () => {
      userService.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'student@gmail.com',
        password: null,
      });

      await expect(
        service.validateUser('student@gmail.com', 'AnyPass123!'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('validateOrCreateGoogleUser', () => {
    const mockEmailQuery = (result: User | null) => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(result),
      };
      userRepository.createQueryBuilder.mockReturnValue(qb);
      return qb;
    };

    it('creates a new verified student user when email is not registered', async () => {
      userRepository.findOne.mockResolvedValue(null);
      mockEmailQuery(null);

      const created = await service.validateOrCreateGoogleUser({
        googleId: 'google-sub-1',
        email: 'NewStudent@Gmail.com',
        name: 'New Student',
        picture: 'https://lh3.googleusercontent.com/avatar.jpg',
      });

      expect(userRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          username: 'New Student',
          email: 'newstudent@gmail.com',
          googleId: 'google-sub-1',
          password: null,
          profile: 'https://lh3.googleusercontent.com/avatar.jpg',
          role: 'user',
          isVerified: true,
        }),
      );
      expect(created.isVerified).toBe(true);
      expect(created.role).toBe('user');
    });

    it('auto-links an existing user account and preserves custom profile photo', async () => {
      const existingUser = {
        id: 'u2',
        email: 'existing@gmail.com',
        username: 'existing',
        role: 'user',
        googleId: null,
        isVerified: false,
        verificationToken: 'old-token',
        verificationTokenExpires: new Date(),
        profile: '/uploads/custom.png',
      } as unknown as User;

      userRepository.findOne.mockResolvedValue(null);
      mockEmailQuery(existingUser);

      const linked = await service.validateOrCreateGoogleUser({
        googleId: 'google-sub-2',
        email: 'existing@gmail.com',
        name: 'Existing User',
        picture: 'https://lh3.googleusercontent.com/google.jpg',
      });

      expect(linked.googleId).toBe('google-sub-2');
      expect(linked.isVerified).toBe(true);
      expect(linked.verificationToken).toBeNull();
      expect(linked.profile).toBe('/uploads/custom.png');
      expect(userRepository.save).toHaveBeenCalledWith(existingUser);
    });

    it('rejects Google login for admin and super_admin accounts', async () => {
      const adminUser = {
        id: 'admin-1',
        email: 'admin@gmail.com',
        role: 'admin',
        googleId: null,
      } as unknown as User;

      userRepository.findOne.mockResolvedValue(null);
      mockEmailQuery(adminUser);

      await expect(
        service.validateOrCreateGoogleUser({
          googleId: 'google-sub-admin',
          email: 'admin@gmail.com',
          name: 'Admin',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(userRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('controller workflow helpers', () => {
    it('returns login view when resolving course registration without user', async () => {
      coursesService.findOne.mockResolvedValue({ id: 'c1', name: 'Course 1' });

      await expect(
        service.resolveCourseRegistrationPage('c1', undefined),
      ).resolves.toEqual({ view: 'login' });
      expect(coursesService.findOne).toHaveBeenCalledWith('c1');
    });

    it('returns mycourse view data when resolving course registration with user', async () => {
      const course = { id: 'c1', name: 'Course 1' };
      const user = { id: 'u1', role: 'user' } as Express.UserPayload;
      coursesService.findOne.mockResolvedValue(course);

      await expect(
        service.resolveCourseRegistrationPage('c1', user),
      ).resolves.toEqual({
        view: 'user/mycourse',
        data: { user, course },
      });
    });

    it('swallows errors when marking user active or inactive', async () => {
      userActivityService.markActive.mockRejectedValueOnce(new Error('db'));
      userActivityService.markInactive.mockRejectedValueOnce(new Error('db'));

      await expect(
        service.markUserActive('u1', 'sess-1'),
      ).resolves.toBeUndefined();
      await expect(service.markUserInactive('u1')).resolves.toBeUndefined();
      await expect(
        service.markUserInactive(undefined),
      ).resolves.toBeUndefined();
      expect(userActivityService.markInactive).toHaveBeenCalledTimes(1);
    });
  });
});
