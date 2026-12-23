import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Category } from 'src/entities/category.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { PortfolioGuide } from 'src/entities/portfolio-guide.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { User } from 'src/entities/user.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { FinalAssignmentService } from 'src/final_assignment/final_assignment.service';
import { Repository } from 'typeorm';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { PortfoliosService } from './portfolios.service';
import { PortfolioMutationService } from './services/portfolio-mutation.service';
import { PortfolioQueryService } from './services/portfolio-query.service';

describe('PortfoliosService & Sub-services', () => {
  const portfolioRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const courseRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
    manager: { getRepository: jest.fn() },
  };
  const userRepo = { findOne: jest.fn() };
  const categoryRepo = { find: jest.fn() };
  const courseTypeRepo = { find: jest.fn() };
  const userCourseRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
  };
  const portfolioGuideRepo = { findOne: jest.fn(), remove: jest.fn() };
  const finalAssignmentService = {
    findByCourse: jest.fn(),
    findSubmissionByUser: jest.fn(),
  };

  const mediaService = {
    deleteFile: jest.fn(),
    deleteFiles: jest.fn(),
    moveContentImages: jest.fn(),
    deleteUnusedImages: jest.fn(),
    cleanupRemovedContentImages: jest.fn(),
  };

  let queryService: PortfolioQueryService;
  let mutationService: PortfolioMutationService;
  let service: PortfoliosService;

  beforeEach(() => {
    jest.clearAllMocks();
    queryService = new PortfolioQueryService(
      portfolioRepo as unknown as Repository<Portofolios>,
      courseRepo as unknown as Repository<Course>,
      categoryRepo as unknown as Repository<Category>,
      courseTypeRepo as unknown as Repository<CourseType>,
      userCourseRepo as unknown as Repository<UserCourse>,
      portfolioGuideRepo as unknown as Repository<PortfolioGuide>,
      finalAssignmentService as unknown as FinalAssignmentService,
    );
    mutationService = new PortfolioMutationService(
      portfolioRepo as unknown as Repository<Portofolios>,
      courseRepo as unknown as Repository<Course>,
      userRepo as unknown as Repository<User>,
      portfolioGuideRepo as unknown as Repository<PortfolioGuide>,
      queryService,
      mediaService,
    );
    service = new PortfoliosService(
      queryService,
      mutationService,
      mediaService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('resolveFormCreatePage', () => {
    it('redirects to edit when user already has a portfolio for the course', async () => {
      portfolioRepo.findOne.mockResolvedValue({ id: 'p-existing' });
      const result = await service.resolveFormCreatePage('u-1', 'c-1');
      expect(result).toEqual({
        status: 'redirect',
        redirectUrl: '/portfolio/formEdit/p-existing',
      });
    });

    it('loads completed courses without portfolio when opened from profile', async () => {
      jest
        .spyOn(queryService, 'findCompletedCoursesWithoutPortfolio')
        .mockResolvedValue([{ value: 'c-1', label: 'Course 1' }]);

      const result = await service.resolveFormCreatePage('u-1', undefined);
      expect(result).toEqual({
        status: 'render',
        data: {
          isFromCourse: false,
          courseId: undefined,
          course: null,
          courses: [{ value: 'c-1', label: 'Course 1' }],
          bareShell: true,
        },
      });
    });
  });

  describe('getFragmentData', () => {
    it('returns null when user is missing, courseId is missing, or not enrolled', async () => {
      expect(await service.getFragmentData(undefined, 'c-1')).toBeNull();
      expect(await service.getFragmentData('u-1', undefined)).toBeNull();

      jest.spyOn(queryService, 'isEnrolledInCourse').mockResolvedValue(false);
      expect(await service.getFragmentData('u-1', 'c-1')).toBeNull();
    });

    it('returns assembled portfolioData when enrolled', async () => {
      jest.spyOn(queryService, 'isEnrolledInCourse').mockResolvedValue(true);
      jest.spyOn(queryService, 'hasCompletedLearning').mockResolvedValue(true);
      jest
        .spyOn(queryService, 'findCourseForPortfolio')
        .mockResolvedValue({ id: 'c-1', name: 'Bootcamp' } as never);
      jest
        .spyOn(queryService, 'findByCourse')
        .mockResolvedValue([{ id: 'p-1' }] as never);

      const result = await service.getFragmentData('u-1', 'c-1');
      expect(result).toEqual({
        portfolioData: {
          currentUserId: 'u-1',
          canCreatePortfolio: true,
          course: { id: 'c-1', name: 'Bootcamp' },
          items: [{ id: 'p-1' }],
        },
        layout: false,
      });
    });
  });

  describe('createFromRequest', () => {
    it('cleans up orphan uploads and does not move temp images when validation fails', async () => {
      userRepo.findOne.mockResolvedValue(null);
      courseRepo.findOne.mockResolvedValue({ id: 'c-1' });

      const result = await service.createFromRequest({
        dto: {
          title: 'Demo',
          description: 'Desc',
          link: 'https://example.com',
          content: '<img src="/asset/portfolio/temp/x.png">',
        } as CreatePortfolioDto,
        body: {
          uploadedImageUrls: ['/asset/portfolio/cover.png'],
          fromCourse: true,
        },
        paramCourseId: 'c-1',
        userId: 'u-1',
      });

      expect(result.status).toBe('error');
      expect(mediaService.moveContentImages).not.toHaveBeenCalled();
      expect(mediaService.deleteFiles).toHaveBeenCalledWith([
        '/asset/portfolio/cover.png',
      ]);
      expect(result.redirectUrl).toBe(
        '/users/profile?tab=course-portfolio&courseId=c-1',
      );
    });

    it('moves content images and saves portfolio after validation passes', async () => {
      userRepo.findOne.mockResolvedValue({ id: 'u-1' });
      courseRepo.findOne.mockResolvedValue({ id: 'c-1' });
      jest.spyOn(queryService, 'isEnrolledInCourse').mockResolvedValue(true);
      jest.spyOn(queryService, 'hasCompletedLearning').mockResolvedValue(true);
      portfolioRepo.findOne.mockResolvedValue(null);
      mediaService.moveContentImages.mockReturnValue(
        '<img src="/asset/portfolio/isi/x.png">',
      );
      const created = { id: 'p-new' } as Portofolios;
      portfolioRepo.create.mockReturnValue(created);
      portfolioRepo.save.mockResolvedValue(created);

      const result = await service.createFromRequest({
        dto: {
          title: 'Demo',
          description: 'Desc',
          link: 'https://example.com',
          content: '<img src="/asset/portfolio/temp/x.png">',
        } as CreatePortfolioDto,
        body: {
          uploadedImageUrls: ['/asset/portfolio/cover.png'],
          fromCourse: true,
        },
        paramCourseId: 'c-1',
        userId: 'u-1',
      });

      expect(result).toEqual({
        status: 'ok',
        data: created,
        redirectUrl: '/users/profile?tab=course-portfolio&courseId=c-1',
      });
      expect(mediaService.deleteFiles).not.toHaveBeenCalled();
    });
  });

  describe('updateFromRequest', () => {
    it('deletes unused old images only after DB update succeeds', async () => {
      const order: string[] = [];
      jest.spyOn(queryService, 'findOwnedOne').mockResolvedValue({
        id: 'p-1',
        image: ['/old-1.png', '/keep.png'],
        content: '<img src="/asset/portfolio/isi/old.png">',
      } as Portofolios);
      mediaService.moveContentImages.mockReturnValue(
        '<img src="/asset/portfolio/isi/new.png">',
      );
      portfolioRepo.update.mockImplementation(() => {
        order.push('db-update');
        return Promise.resolve({});
      });
      mediaService.deleteUnusedImages.mockImplementation(() => {
        order.push('delete-unused');
        return Promise.resolve([]);
      });
      mediaService.cleanupRemovedContentImages.mockImplementation(() => {
        order.push('cleanup-content');
        return Promise.resolve();
      });

      const result = await service.updateFromRequest({
        portfolioId: 'p-1',
        courseId: 'c-1',
        dto: {
          title: 'Updated',
          description: 'Desc',
          link: 'https://updated.example.com',
          content: '<img src="/asset/portfolio/temp/new.png">',
        },
        body: {
          keepImages: ['/keep.png'],
          uploadedImageUrls: ['/new-cover.png'],
        },
        userId: 'u-1',
      });

      expect(result).toEqual({
        status: 'ok',
        redirectUrl: '/users/profile?tab=course-portfolio&courseId=c-1',
      });
      expect(order).toEqual(['db-update', 'delete-unused', 'cleanup-content']);
      expect(portfolioRepo.update).toHaveBeenCalledWith('p-1', {
        title: 'Updated',
        description: 'Desc',
        link: 'https://updated.example.com',
        image: ['/keep.png', '/new-cover.png'],
        content: '<img src="/asset/portfolio/isi/new.png">',
        contentHtml: '<img src="/asset/portfolio/isi/new.png">',
      });
    });

    it('cleans up newly uploaded files and keeps old files when DB update fails', async () => {
      jest.spyOn(queryService, 'findOwnedOne').mockResolvedValue({
        id: 'p-1',
        image: ['/old.png'],
        content: '',
      } as Portofolios);
      portfolioRepo.update.mockRejectedValue(new Error('DB write error'));

      const result = await service.updateFromRequest({
        portfolioId: 'p-1',
        courseId: 'c-1',
        dto: { title: 'Updated' },
        body: {
          uploadedImageUrls: ['/orphan.png'],
          from: 'portfolio',
        },
        userId: 'u-1',
      });

      expect(result).toEqual({
        status: 'error',
        message: 'DB write error',
        redirectUrl: '/users/profile?tab=portfolio',
      });
      expect(mediaService.deleteFiles).toHaveBeenCalledWith(['/orphan.png']);
      expect(mediaService.deleteUnusedImages).not.toHaveBeenCalled();
    });
  });

  describe('removeFromRequest', () => {
    it('removes DB record before deleting cover images for owned portfolio', async () => {
      const order: string[] = [];
      jest.spyOn(queryService, 'findOwnedOne').mockResolvedValue({
        id: 'p-1',
        image: ['/a.png', '/b.png'],
      } as Portofolios);
      portfolioRepo.remove.mockImplementation(() => {
        order.push('db-remove');
        return Promise.resolve({});
      });
      mediaService.deleteFiles.mockImplementation(() => {
        order.push('delete-files');
        return Promise.resolve();
      });

      const result = await service.removeFromRequest({
        portfolioId: 'p-1',
        courseId: 'c-1',
        userId: 'u-1',
        userRole: 'user',
      });

      expect(result).toEqual({
        status: 'ok',
        redirectUrl: '/users/profile?tab=course-portfolio&courseId=c-1',
      });
      expect(order).toEqual(['db-remove', 'delete-files']);
      expect(mediaService.deleteFiles).toHaveBeenCalledWith([
        '/a.png',
        '/b.png',
      ]);
    });

    it('uses findOne and redirects to admin detail for privileged role', async () => {
      const findOneSpy = jest
        .spyOn(queryService, 'findOne')
        .mockResolvedValue({ id: 'p-1', image: [] } as unknown as Portofolios);
      portfolioRepo.remove.mockResolvedValue({});

      const result = await service.removeFromRequest({
        portfolioId: 'p-1',
        courseId: 'c-1',
        userId: 'admin-1',
        userRole: 'super_admin',
      });

      expect(findOneSpy).toHaveBeenCalledWith('p-1');
      expect(result).toEqual({
        status: 'ok',
        redirectUrl: '/program/detail/program/admin/c-1',
      });
    });

    it('does not delete files if DB removal fails', async () => {
      jest
        .spyOn(queryService, 'findOwnedOne')
        .mockRejectedValue(new ForbiddenException('Not owner'));

      const result = await service.removeFromRequest({
        portfolioId: 'p-1',
        courseId: 'c-1',
        userId: 'u-2',
        userRole: 'user',
      });

      expect(result.status).toBe('error');
      expect(mediaService.deleteFiles).not.toHaveBeenCalled();
    });

    it('throws NotFoundException in findOne when portfolio is missing', async () => {
      portfolioRepo.findOne.mockResolvedValue(null);
      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
