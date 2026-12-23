import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Alumni } from 'src/entities/alumni.entity';
import { Course } from 'src/entities/course.entity';
import { AlumniService } from './alumni.service';
import { CreateAlumnusDto } from './dto/create-alumnus.dto';
import { AlumniMediaService } from './services/alumni-media.service';
import { AlumniMutationService } from './services/alumni-mutation.service';
import { AlumniQueryService } from './services/alumni-query.service';

describe('AlumniService', () => {
  let service: AlumniService;
  let alumniRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let courseRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
  };
  let mediaService: {
    deleteFile: jest.Mock;
  };

  beforeEach(async () => {
    alumniRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((data: Partial<Alumni>) => data as Alumni),
      save: jest.fn((data: Alumni) => Promise.resolve(data)),
      remove: jest.fn((data: Alumni) => Promise.resolve(data)),
      createQueryBuilder: jest.fn(),
    };
    courseRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
    };
    mediaService = {
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AlumniService,
        AlumniQueryService,
        AlumniMutationService,
        { provide: AlumniMediaService, useValue: mediaService },
        { provide: getRepositoryToken(Alumni), useValue: alumniRepo },
        { provide: getRepositoryToken(Course), useValue: courseRepo },
      ],
    }).compile();

    service = module.get<AlumniService>(AlumniService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createWithProfile', () => {
    const baseDto: CreateAlumnusDto = {
      profile: '',
      name: ['Budi'],
      message: ['Mantap'],
      currentPosition: ['Engineer'],
      rating: '4',
      courseId: 'course-1',
    };

    it('creates alumni with uploaded profile URL and overridden courseId', async () => {
      const course = { id: 'course-override' } as Course;
      courseRepo.findOne.mockResolvedValue(course);

      await service.createWithProfile(
        baseDto,
        { uploadedImageUrls: ['/uploads/alumni/new.png'] },
        'course-override',
      );

      expect(courseRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'course-override' },
      });
      expect(alumniRepo.create).toHaveBeenCalledWith({
        ...baseDto,
        profile: '/uploads/alumni/new.png',
        courseId: 'course-override',
        rating: '4',
        course,
      });
      expect(alumniRepo.save).toHaveBeenCalled();
      expect(mediaService.deleteFile).not.toHaveBeenCalled();
    });

    it('cleans up newly uploaded file when course is not found', async () => {
      courseRepo.findOne.mockResolvedValue(null);

      await expect(
        service.createWithProfile(
          baseDto,
          { uploadedImageUrls: ['/uploads/alumni/orphan.png'] },
          'missing-course',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/uploads/alumni/orphan.png',
      );
    });

    it('cleans up newly uploaded file when rating is invalid', async () => {
      courseRepo.findOne.mockResolvedValue({ id: 'course-1' });

      await expect(
        service.createWithProfile(
          { ...baseDto, rating: '9' as unknown as CreateAlumnusDto['rating'] },
          { uploadedImageUrls: ['/uploads/alumni/orphan.png'] },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/uploads/alumni/orphan.png',
      );
    });
  });

  describe('updateWithProfile', () => {
    it('saves DB first and deletes old profile file only after success', async () => {
      const order: string[] = [];
      const existing = {
        id: 'alumni-1',
        profile: '/uploads/alumni/old.png',
        rating: '5',
      } as Alumni;
      alumniRepo.findOne.mockResolvedValue(existing);
      alumniRepo.save.mockImplementation((entity: Alumni) => {
        order.push('db-save');
        return Promise.resolve(entity);
      });
      mediaService.deleteFile.mockImplementation(() => {
        order.push('delete-file');
        return Promise.resolve();
      });

      const updated = await service.updateWithProfile(
        'alumni-1',
        { name: ['Updated'] },
        true,
        { uploadedImageUrls: ['/uploads/alumni/new.png'] },
      );

      expect(updated.profile).toBe('/uploads/alumni/new.png');
      expect(updated.rating).toBe('5');
      expect(order).toEqual(['db-save', 'delete-file']);
      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/uploads/alumni/old.png',
      );
    });

    it('cleans up newly uploaded file and preserves old file when DB save fails', async () => {
      alumniRepo.findOne.mockResolvedValue({
        id: 'alumni-1',
        profile: '/uploads/alumni/old.png',
        rating: '5',
      });
      alumniRepo.save.mockRejectedValue(new Error('DB write error'));

      await expect(
        service.updateWithProfile('alumni-1', { name: ['Updated'] }, true, {
          uploadedImageUrls: ['/uploads/alumni/new.png'],
        }),
      ).rejects.toThrow('DB write error');

      expect(mediaService.deleteFile).toHaveBeenCalledTimes(1);
      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/uploads/alumni/new.png',
      );
    });

    it('does not delete old file when no new profile is uploaded', async () => {
      alumniRepo.findOne.mockResolvedValue({
        id: 'alumni-1',
        profile: '/uploads/alumni/old.png',
        rating: '3',
      });

      await service.updateWithProfile(
        'alumni-1',
        { name: ['Updated'] },
        false,
        { uploadedImageUrls: [] },
      );

      expect(mediaService.deleteFile).not.toHaveBeenCalled();
    });

    it('does not delete profile file when old and new paths are identical', async () => {
      alumniRepo.findOne.mockResolvedValue({
        id: 'alumni-1',
        profile: '/uploads/alumni/same.png',
        rating: '5',
      });

      await service.updateWithProfile('alumni-1', {}, true, {
        uploadedImageUrls: ['/uploads/alumni/same.png'],
      });

      expect(mediaService.deleteFile).not.toHaveBeenCalled();
    });
  });

  describe('removeWithAssets', () => {
    it('deletes DB record before deleting profile file', async () => {
      const order: string[] = [];
      const existing = {
        id: 'alumni-1',
        profile: '/uploads/alumni/old.png',
      } as Alumni;
      alumniRepo.findOne.mockResolvedValue(existing);
      alumniRepo.remove.mockImplementation((entity: Alumni) => {
        order.push('db-remove');
        return Promise.resolve(entity);
      });
      mediaService.deleteFile.mockImplementation(() => {
        order.push('delete-file');
        return Promise.resolve();
      });

      await service.removeWithAssets('alumni-1');

      expect(order).toEqual(['db-remove', 'delete-file']);
      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/uploads/alumni/old.png',
      );
    });

    it('does not delete file when alumni is not found', async () => {
      alumniRepo.findOne.mockResolvedValue(null);

      await expect(service.removeWithAssets('missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(mediaService.deleteFile).not.toHaveBeenCalled();
    });
  });

  describe('view-model helpers', () => {
    it('returns courses for create-by-category form', async () => {
      const courses = [{ id: 'course-1' } as Course];
      courseRepo.find.mockResolvedValue(courses);

      const viewData = await service.getCreateByCategoryFormViewData('cat-1');

      expect(courseRepo.find).toHaveBeenCalledWith({
        where: { category: { id: 'cat-1' } },
      });
      expect(viewData).toEqual({ course: courses });
    });

    it('returns alumni and category courses for edit-by-category form', async () => {
      const alumni = {
        id: 'alumni-1',
        course: { category: { id: 'cat-1' } },
      } as Alumni;
      const courses = [{ id: 'course-1' } as Course];
      alumniRepo.findOne.mockResolvedValue(alumni);
      courseRepo.find.mockResolvedValue(courses);

      const viewData = await service.getEditByCategoryFormViewData('alumni-1');

      expect(viewData).toEqual({ alumni, course: courses });
    });

    it('clamps query pagination and maps response for getFilteredAlumniResponse', async () => {
      const items = [{ id: 'alumni-1' } as Alumni];
      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([items, 12]),
      };
      alumniRepo.createQueryBuilder.mockReturnValue(qb);

      const response = await service.getFilteredAlumniResponse({
        category_id: 'cat-1',
        search: 'Budi',
        page: '2',
        limit: '99',
      });

      expect(qb.where).toHaveBeenCalledWith('kelas.kategori_id = :kategoriId', {
        kategoriId: 'cat-1',
      });
      expect(qb.skip).toHaveBeenCalledWith(50);
      expect(qb.take).toHaveBeenCalledWith(50);
      expect(response).toEqual({
        data: items,
        totalItems: 12,
        totalPages: 1,
        currentPage: 2,
      });
    });
  });
});
