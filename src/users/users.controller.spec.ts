import {
  BadRequestException,
  ForbiddenException,
  HttpStatus,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { UploadService } from 'src/common/upload/upload.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('UsersController', () => {
  let controller: UsersController;
  let usersService: Partial<Record<keyof UsersService, jest.Mock>>;

  beforeEach(async () => {
    usersService = {
      create: jest.fn(),
      findOne: jest.fn(),
      findAllPaginated: jest.fn(),
      filterAdminUsers: jest.fn(),
      resolveForgotPasswordPage: jest.fn(),
      requestPasswordReset: jest.fn(),
      getProfilePageData: jest.fn(),
      getLearningFragmentData: jest.fn(),
      updateOwnAccount: jest.fn(),
      removeWithAssets: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: usersService,
        },
        {
          provide: UploadService,
          useValue: {},
        },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('should return 400 and json error with email field on duplicate email for ajax requests', async () => {
      usersService.create!.mockRejectedValue(
        new BadRequestException(
          'Email sudah terdaftar. Silakan gunakan alamat email lain.',
        ),
      );

      const mockReq = {
        xhr: true,
        headers: {},
        body: {},
        flash: jest.fn(),
      } as unknown as Request;

      const statusSpy = jest.fn().mockReturnThis();
      const jsonSpy = jest.fn();
      const mockRes = {
        status: statusSpy,
        json: jsonSpy,
        redirect: jest.fn(),
      } as unknown as Response;

      const dto = {
        username: 'johndoe',
        email: 'duplicate@example.com',
        password: 'Password1!',
        confirm_password: 'Password1!',
        role: 'user',
      } as unknown as CreateUserDto;

      await controller.create(dto, mockRes, mockReq);

      expect(statusSpy).toHaveBeenCalledWith(400);
      expect(jsonSpy).toHaveBeenCalledWith({
        success: false,
        message: 'Email sudah terdaftar. Silakan gunakan alamat email lain.',
        field: 'email',
      });
    });

    it('should return json success on valid ajax creation', async () => {
      usersService.create!.mockResolvedValue({ id: 'uuid-1' });

      const mockReq = {
        xhr: true,
        headers: {},
        body: { uploadedImageUrls: ['/asset/profile_user/1.png'] },
        flash: jest.fn(),
      } as unknown as Request;

      const jsonSpy = jest.fn();
      const mockRes = {
        status: jest.fn().mockReturnThis(),
        json: jsonSpy,
        redirect: jest.fn(),
      } as unknown as Response;

      const dto = {
        username: 'newuser',
        email: 'new@example.com',
        password: 'Password1!',
        confirm_password: 'Password1!',
        role: 'user',
      } as unknown as CreateUserDto;

      await controller.create(dto, mockRes, mockReq);

      expect(usersService.create).toHaveBeenCalledWith(
        dto,
        '/asset/profile_user/1.png',
      );
      expect(jsonSpy).toHaveBeenCalledWith({
        success: true,
        redirect: '/users',
      });
    });
  });

  describe('profile & fragments', () => {
    it('renders user/user_profile/index using viewData assembled by UsersService', async () => {
      const viewData = {
        user: { id: 'u1', role: 'user' },
        hasBiodata: true,
        initialSection: 'dashboard',
        bareShell: true,
      };
      usersService.getProfilePageData!.mockResolvedValue(viewData);

      const renderSpy = jest.fn();
      const mockRes = {
        render: renderSpy,
        redirect: jest.fn(),
      } as unknown as Response;
      const mockReq = {
        user: { id: 'u1', role: 'user' },
        query: { tab: 'dashboard' },
      } as unknown as Request;

      await controller.profile(mockRes, mockReq);

      expect(usersService.getProfilePageData).toHaveBeenCalledWith('u1', {
        courseId: undefined,
        tab: 'dashboard',
      });
      expect(renderSpy).toHaveBeenCalledWith(
        'user/user_profile/index',
        viewData,
      );
    });

    it('passes cookie/locals lang and service data in learningFragment', async () => {
      usersService.getLearningFragmentData!.mockResolvedValue({
        category: [{ id: 'c1' }],
        courseType: [{ id: 'ct1' }],
      });

      const renderSpy = jest.fn();
      const mockRes = {
        render: renderSpy,
        locals: { lang: 'id' },
      } as unknown as Response;
      const mockReq = {
        user: { id: 'u1', role: 'user' },
        cookies: {},
      } as unknown as Request;

      await controller.learningFragment(mockReq, mockRes);

      expect(renderSpy).toHaveBeenCalledWith(
        'partials/user/sidebar_user_profile/my_learning/index',
        {
          user: { id: 'u1', role: 'user' },
          category: [{ id: 'c1' }],
          courseType: [{ id: 'ct1' }],
          lang: 'id',
          layout: false,
        },
      );
    });
  });

  describe('update & filterUsers', () => {
    it('returns 403 JSON when updateOwnAccount throws ForbiddenException for JSON requests', async () => {
      usersService.updateOwnAccount!.mockRejectedValue(
        new ForbiddenException('Failed to update user'),
      );

      const statusSpy = jest.fn().mockReturnThis();
      const jsonSpy = jest.fn();
      const mockRes = {
        status: statusSpy,
        json: jsonSpy,
        redirect: jest.fn(),
      } as unknown as Response;
      const mockReq = {
        user: { id: 'u1', role: 'user' },
        headers: { accept: 'application/json' },
        flash: jest.fn(),
      } as unknown as Request;

      await controller.update('u2', mockRes, mockReq, {});

      expect(statusSpy).toHaveBeenCalledWith(HttpStatus.FORBIDDEN);
      expect(jsonSpy).toHaveBeenCalledWith({
        message: 'Failed to update user',
      });
    });

    it('delegates filterUsers pagination and response payload to UsersService', async () => {
      const payload = {
        data: [],
        totalItems: 0,
        totalPages: 0,
        currentPage: 1,
      };
      usersService.filterAdminUsers!.mockResolvedValue(payload);

      const jsonSpy = jest.fn();
      const mockRes = { json: jsonSpy } as unknown as Response;

      await controller.filterUsers(mockRes, 'indra', 'user', 'true', '1', '5');

      expect(usersService.filterAdminUsers).toHaveBeenCalledWith({
        search: 'indra',
        role: 'user',
        status: 'true',
        page: '1',
        limit: '5',
      });
      expect(jsonSpy).toHaveBeenCalledWith(payload);
    });
  });
});
