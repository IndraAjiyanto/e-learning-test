import { Test, TestingModule } from '@nestjs/testing';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';
import { UploadService } from 'src/common/upload/upload.service';
import { Reflector } from '@nestjs/core';
import { Request, Response } from 'express';

describe('CoursesController', () => {
  let controller: CoursesController;
  let coursesService: {
    getEditFormData: jest.Mock;
    getStartLearningFragmentView: jest.Mock;
    getSessionDetailViewData: jest.Mock;
    getPublicProgramDetailView: jest.Mock;
  };

  beforeEach(async () => {
    coursesService = {
      getEditFormData: jest.fn(),
      getStartLearningFragmentView: jest.fn(),
      getSessionDetailViewData: jest.fn(),
      getPublicProgramDetailView: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CoursesController],
      providers: [
        { provide: CoursesService, useValue: coursesService },
        { provide: UploadService, useValue: {} },
        Reflector,
      ],
    }).compile();

    controller = module.get<CoursesController>(CoursesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('formEdit', () => {
    it('should render admin/course/edit with data assembled by CoursesService', async () => {
      const editData = {
        course: { id: 'course-1', name: 'Bootcamp Fullstack' },
        category: [{ id: 'cat-1', name: 'Web' }],
        courseType: [{ id: 'type-1', nameClassesType: 'Online' }],
        technologies: [{ id: 'tech-1', name: 'Node.js' }],
        mentorings: [{ id: 'ment-1' }],
        learningStructureLocked: false,
        learningStructureLockHint: undefined,
      };
      coursesService.getEditFormData.mockResolvedValue(editData);

      const renderSpy = jest.fn();
      const redirectSpy = jest.fn();
      const mockRes = {
        render: renderSpy,
        redirect: redirectSpy,
      } as unknown as Response;

      const mockUser = { id: 'admin-1', role: 'super_admin' };
      const mockReq = {
        user: mockUser,
        flash: jest.fn(),
      } as unknown as Request;

      await controller.formEdit(mockRes, 'course-1', 'cat-1', mockReq);

      expect(coursesService.getEditFormData).toHaveBeenCalledWith('course-1');
      expect(renderSpy).toHaveBeenCalledWith('admin/course/edit', {
        ...editData,
        user: mockUser,
        categoryId: 'cat-1',
      });
      expect(redirectSpy).not.toHaveBeenCalled();
    });

    it('should redirect to /program if course is not found', async () => {
      coursesService.getEditFormData.mockResolvedValue(null);

      const renderSpy = jest.fn();
      const redirectSpy = jest.fn();
      const mockRes = {
        render: renderSpy,
        redirect: redirectSpy,
      } as unknown as Response;

      const flashSpy = jest.fn();
      const mockReq = {
        user: { id: 'admin-1' },
        flash: flashSpy,
      } as unknown as Request;

      await controller.formEdit(mockRes, 'invalid-id', '', mockReq);

      expect(flashSpy).toHaveBeenCalledWith('error', 'Program not found');
      expect(redirectSpy).toHaveBeenCalledWith('/program');
      expect(renderSpy).not.toHaveBeenCalled();
    });
  });

  describe('myCourseFragment', () => {
    it('should send empty string when service returns null (no active course)', async () => {
      coursesService.getStartLearningFragmentView.mockResolvedValue(null);

      const sendSpy = jest.fn();
      const renderSpy = jest.fn();
      const mockRes = {
        send: sendSpy,
        render: renderSpy,
        locals: { lang: 'id' },
      } as unknown as Response;
      const mockReq = {
        user: { id: 'user-1', role: 'user' },
      } as unknown as Request;

      await controller.myCourseFragment('user-1', mockRes, mockReq);

      expect(sendSpy).toHaveBeenCalledWith('');
      expect(renderSpy).not.toHaveBeenCalled();
    });

    it('should render view and data returned by getStartLearningFragmentView', async () => {
      const mockCourse = {
        id: 'nb-1',
        name: 'Faster Class',
        programType: 'non_bootcamp',
        status: 'launch',
      };
      coursesService.getStartLearningFragmentView.mockResolvedValue({
        view: 'partials/user/sidebar_user_profile/my_learning/start_learning/non_bootcamp',
        data: {
          course: mockCourse,
          syllabuses: [],
          caps: {},
          isProgramNotStarted: false,
          isNonBootcamp: true,
        },
      });

      const renderSpy = jest.fn();
      const mockRes = {
        render: renderSpy,
        locals: { lang: 'id' },
      } as unknown as Response;
      const mockUser = { id: 'user-1', role: 'user' };
      const mockReq = { user: mockUser } as unknown as Request;

      await controller.myCourseFragment('user-1', mockRes, mockReq, 'nb-1');

      expect(coursesService.getStartLearningFragmentView).toHaveBeenCalledWith(
        'user-1',
        'nb-1',
      );
      expect(renderSpy).toHaveBeenCalledWith(
        'partials/user/sidebar_user_profile/my_learning/start_learning/non_bootcamp',
        expect.objectContaining({
          course: mockCourse,
          user: mockUser,
          lang: 'id',
          layout: false,
          isProgramNotStarted: false,
          isNonBootcamp: true,
        }),
      );
    });
  });

  describe('detail', () => {
    it('should redirect enrolled student to myProgram backoffice learning area', async () => {
      coursesService.getPublicProgramDetailView.mockResolvedValue({
        status: 'enrolled_redirect',
        redirectUrl: '/program/myProgram/user-1?courseId=course-1',
      });

      const redirectSpy = jest.fn();
      const renderSpy = jest.fn();
      const mockRes = {
        redirect: redirectSpy,
        render: renderSpy,
      } as unknown as Response;
      const mockReq = {
        user: { id: 'user-1', role: 'user' },
      } as unknown as Request;

      await controller.detail('course-1', mockRes, mockReq);

      expect(redirectSpy).toHaveBeenCalledWith(
        '/program/myProgram/user-1?courseId=course-1',
      );
      expect(renderSpy).not.toHaveBeenCalled();
    });
  });
});
