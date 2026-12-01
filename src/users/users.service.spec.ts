import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from 'src/entities/user.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Certificates } from 'src/entities/certificate.entity';
import { EmailService } from 'src/common/email/email.service';
import { BadRequestException } from '@nestjs/common';

describe('UsersService', () => {
  let service: UsersService;
  let userRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let certificateRepository: {
    count: jest.Mock;
  };
  let emailService: {
    sendAdminVerificationEmail: jest.Mock;
  };

  beforeEach(async () => {
    userRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
    };
    certificateRepository = {
      count: jest.fn().mockResolvedValue(0),
    };
    emailService = {
      sendAdminVerificationEmail: jest.fn(),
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
});
