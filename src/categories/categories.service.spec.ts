import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CategoriesService } from './categories.service';
import { CreateCategoriesDto } from './dto/create-categories.dto';
import { CategoryMediaService } from './services/category-media.service';
import { CategoryMutationService } from './services/category-mutation.service';
import { CategoryQueryService } from './services/category-query.service';

describe('CategoriesService', () => {
  const createMockFile = (
    overrides: Partial<Express.Multer.File> = {},
  ): Express.Multer.File =>
    ({
      originalname: 'icon.svg',
      mimetype: 'image/svg+xml',
      size: 1024,
      buffer: Buffer.from('<svg></svg>'),
      ...overrides,
    }) as Express.Multer.File;

  const baseDto: CreateCategoriesDto = {
    name: 'Web Dev',
    type: 'Paid Program',
    no: 1,
    icon: '',
    description: ['desc'],
    text: { id: 'ID', en: 'EN', ja: 'JA' } as unknown as string[],
    contact: '08123456789',
    courseType: ['ct-1'],
  };

  let queryService: jest.Mocked<CategoryQueryService>;
  let mutationService: CategoryMutationService;
  let mediaService: CategoryMediaService;
  let service: CategoriesService;

  let categoryRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
    remove: jest.Mock;
    count: jest.Mock;
    createQueryBuilder: jest.Mock;
    manager: {
      query: jest.Mock;
      create: jest.Mock;
      save: jest.Mock;
      remove: jest.Mock;
      transaction: jest.Mock;
    };
  };
  let courseTypeRepo: { findByIds: jest.Mock; find: jest.Mock };
  let qb: {
    select: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    getRawMany: jest.Mock;
    getOne: jest.Mock;
  };

  beforeEach(() => {
    qb = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
      getOne: jest.fn().mockResolvedValue(null),
    };

    const manager = {
      query: jest.fn().mockResolvedValue([]),
      create: jest.fn((_entity, data: Record<string, unknown>) => ({
        id: 'cat-1',
        ...data,
      })),
      save: jest.fn((cat: unknown) => Promise.resolve(cat)),
      remove: jest.fn().mockResolvedValue(undefined),
      transaction: jest.fn(),
    };
    manager.transaction.mockImplementation(
      (cb: (mgr: typeof manager) => unknown) => cb(manager),
    );

    categoryRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      remove: jest.fn().mockResolvedValue(undefined),
      count: jest.fn().mockResolvedValue(2),
      createQueryBuilder: jest.fn().mockReturnValue(qb),
      manager,
    };

    courseTypeRepo = {
      findByIds: jest.fn().mockResolvedValue([{ id: 'ct-1' }]),
      find: jest.fn().mockResolvedValue([{ id: 'ct-1' }]),
    };

    mediaService = new CategoryMediaService();
    queryService = {
      findOne: jest.fn(),
      getCreateFormViewData: jest.fn(),
      getEditFormViewData: jest.fn(),
      getProgramPageViewData: jest.fn(),
      count: jest.fn(),
      getTakenNumbers: jest.fn(),
      getTakenCategoryNames: jest.fn(),
      findOneCategory: jest.fn(),
      findCourseTypes: jest.fn(),
      findAll: jest.fn(),
      findCourseByCategory: jest.fn(),
      findCourseByCategoryAll: jest.fn(),
      findCourseByCourseType: jest.fn(),
      findBenefitByCategory: jest.fn(),
      findFaqByCategory: jest.fn(),
      findAlumniByCategory: jest.fn(),
      findGalleryByCategory: jest.fn(),
      findPortfolioByCategory: jest.fn(),
    } as unknown as jest.Mocked<CategoryQueryService>;

    mutationService = new CategoryMutationService(
      categoryRepo as never,
      courseTypeRepo as never,
      queryService,
      mediaService,
    );

    service = new CategoriesService(
      queryService,
      mutationService,
      mediaService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('CategoryQueryService view builders', () => {
    it('builds create & edit form view data in parallel', async () => {
      const courseRepo = { createQueryBuilder: jest.fn(), find: jest.fn() };
      const relationRepo = { find: jest.fn().mockResolvedValue([]) };
      const realQuery = new CategoryQueryService(
        categoryRepo as never,
        courseRepo as never,
        courseTypeRepo as never,
        relationRepo as never,
        relationRepo as never,
        relationRepo as never,
        relationRepo as never,
        relationRepo as never,
        { sumStudent: jest.fn().mockResolvedValue(0) } as never,
      );

      qb.getRawMany
        .mockResolvedValueOnce([{ no: 1 }, { no: 2 }])
        .mockResolvedValueOnce([{ name: 'UI/UX' }]);

      const createData = await realQuery.getCreateFormViewData();
      expect(createData.noNumbers).toEqual([1, 2, 3]);
      expect(createData.takenNumbers).toEqual([1, 2]);
      expect(createData.takenCategoryNames).toEqual(['UI/UX']);

      categoryRepo.findOne.mockResolvedValue({ id: 'cat-1', name: 'UI/UX' });
      qb.getRawMany
        .mockResolvedValueOnce([{ no: 2 }])
        .mockResolvedValueOnce([{ name: 'Web' }]);

      const editData = await realQuery.getEditFormViewData('cat-1');
      expect(editData.category.id).toBe('cat-1');
      expect(editData.noNumbers).toEqual([1, 2]);
      expect(editData.takenNumbers).toEqual([2]);
      expect(editData.takenCategoryNames).toEqual(['Web']);
    });

    it('builds program page results by category type', async () => {
      const emptyRepo = { find: jest.fn().mockResolvedValue([]) };
      const portfolioRepo = {
        find: jest.fn().mockResolvedValue([{ id: 'p1' }]),
      };
      const courseQb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
      };
      const realQuery = new CategoryQueryService(
        categoryRepo as never,
        { createQueryBuilder: jest.fn().mockReturnValue(courseQb) } as never,
        courseTypeRepo as never,
        emptyRepo as never,
        emptyRepo as never,
        emptyRepo as never,
        emptyRepo as never,
        portfolioRepo as never,
        { sumStudent: jest.fn().mockResolvedValue(0) } as never,
      );

      categoryRepo.findOne.mockResolvedValueOnce({
        id: 'c1',
        name: 'Program Japan',
        contact: '08123',
        type: 'Special Program',
      });
      const special = await realQuery.getProgramPageViewData('Program Japan');
      expect(special?.template).toBe('special_program');
      expect(special?.viewData.category.contact).toBe('628123');
      if (special?.template === 'special_program') {
        expect(special.viewData.isJapan).toBe(true);
      }

      categoryRepo.findOne.mockResolvedValueOnce({
        id: 'c2',
        name: 'Bootcamp',
        contact: '08999',
        type: 'Paid Program',
      });
      const paid = await realQuery.getProgramPageViewData('Bootcamp');
      expect(paid?.template).toBe('paid_program');
      if (paid?.template === 'paid_program') {
        expect(paid.viewData.portfolio).toEqual([{ id: 'p1' }]);
      }

      categoryRepo.findOne.mockResolvedValueOnce({
        id: 'c3',
        name: 'Webinar',
        contact: '08777',
        type: 'Free Program',
      });
      const free = await realQuery.getProgramPageViewData('Webinar');
      expect(free?.template).toBe('free_program');
      expect(portfolioRepo.find).toHaveBeenCalledTimes(1);
    });
  });

  describe('CategoryMediaService', () => {
    it('validates file size and allowed mime types', () => {
      expect(() =>
        mediaService.validateCategoryUploads({
          iconFile: createMockFile({ size: 6 * 1024 * 1024 }),
        }),
      ).toThrow(BadRequestException);

      expect(() =>
        mediaService.validateCategoryUploads({
          heroFile: createMockFile({ mimetype: 'application/pdf' }),
        }),
      ).toThrow(BadRequestException);
    });
  });

  describe('CategoryMutationService file lifecycle', () => {
    it('cleans up uploaded files when create fails', async () => {
      const saveSpy = jest
        .spyOn(mediaService, 'saveFile')
        .mockResolvedValueOnce('/asset/category/icon.svg')
        .mockResolvedValueOnce('/asset/category/hero.svg');
      const deleteSpy = jest
        .spyOn(mediaService, 'deleteFiles')
        .mockResolvedValue(undefined);
      qb.getOne.mockResolvedValue({ id: 'dup', name: 'Web Dev' });

      await expect(
        service.createWithFiles(baseDto, {
          icon: [createMockFile()],
          hero_section_image: [createMockFile({ originalname: 'hero.svg' })],
        }),
      ).rejects.toThrow(BadRequestException);

      expect(saveSpy).toHaveBeenCalledTimes(2);
      expect(deleteSpy).toHaveBeenCalledWith([
        '/asset/category/icon.svg',
        '/asset/category/hero.svg',
      ]);
    });

    it('deletes old files only after DB update succeeds', async () => {
      const existing = {
        id: 'cat-1',
        name: 'Web Dev',
        no: 1,
        icon: '/asset/category/old-icon.svg',
        hero_section_image: '/asset/category/old-hero.svg',
      };
      queryService.findOne.mockResolvedValue(existing as never);
      jest
        .spyOn(mediaService, 'saveFile')
        .mockResolvedValueOnce('/asset/category/new-icon.svg');
      const deleteSpy = jest
        .spyOn(mediaService, 'deleteFiles')
        .mockResolvedValue(undefined);

      await service.updateWithFiles(
        'cat-1',
        { name: 'Web Dev Updated' },
        { icon: [createMockFile()] },
      );

      expect(categoryRepo.manager.save).toHaveBeenCalled();
      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(deleteSpy).toHaveBeenCalledWith(['/asset/category/old-icon.svg']);
    });

    it('cleans up new uploaded files and keeps old files when update fails', async () => {
      const existing = {
        id: 'cat-1',
        name: 'Web Dev',
        no: 1,
        icon: '/asset/category/old-icon.svg',
      };
      queryService.findOne.mockResolvedValue(existing as never);
      jest
        .spyOn(mediaService, 'saveFile')
        .mockResolvedValueOnce('/asset/category/new-icon.svg');
      const deleteSpy = jest
        .spyOn(mediaService, 'deleteFiles')
        .mockResolvedValue(undefined);
      qb.getOne.mockResolvedValue({ id: 'other', name: 'Duplicate' });

      await expect(
        service.updateWithFiles(
          'cat-1',
          { name: 'Duplicate' },
          { icon: [createMockFile()] },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(deleteSpy).toHaveBeenCalledWith(['/asset/category/new-icon.svg']);
      expect(deleteSpy).not.toHaveBeenCalledWith([
        '/asset/category/old-icon.svg',
      ]);
    });

    it('removes DB record first and deletes assets afterwards', async () => {
      const calls: string[] = [];
      categoryRepo.findOne.mockResolvedValue({
        id: 'cat-1',
        name: 'Empty',
        no: 2,
        icon: '/asset/category/icon.svg',
        hero_section_image: '/asset/category/hero.svg',
        courses: [],
      });
      categoryRepo.manager.remove.mockImplementation(() => {
        calls.push('db-remove');
        return Promise.resolve(undefined);
      });
      jest.spyOn(mediaService, 'deleteFiles').mockImplementation(() => {
        calls.push('delete-files');
        return Promise.resolve(undefined);
      });

      const res = await service.remove('cat-1');
      expect(res).toEqual({ message: 'category successfully deleted' });
      expect(calls).toEqual(['db-remove', 'delete-files']);
    });

    it('blocks removeMany when a category still has programs', async () => {
      categoryRepo.find.mockResolvedValue([
        { id: 'c1', name: 'Tech', courses: [{ id: 'course-1' }] },
      ]);
      const deleteSpy = jest
        .spyOn(mediaService, 'deleteFiles')
        .mockResolvedValue(undefined);

      await expect(service.removeManyFromRawIds('c1')).rejects.toThrow(
        BadRequestException,
      );
      expect(categoryRepo.remove).not.toHaveBeenCalled();
      expect(deleteSpy).not.toHaveBeenCalled();
    });

    it('removes DB rows before deleting files in removeManyFromRawIds', async () => {
      const calls: string[] = [];
      categoryRepo.find.mockResolvedValue([
        {
          id: 'c1',
          name: 'A',
          courses: [],
          icon: '/a.svg',
          hero_section_image: null,
        },
        {
          id: 'c2',
          name: 'B',
          courses: [],
          icon: null,
          hero_section_image: '/b.svg',
        },
      ]);
      categoryRepo.remove.mockImplementation(() => {
        calls.push('db-remove');
        return Promise.resolve(undefined);
      });
      const deleteSpy = jest
        .spyOn(mediaService, 'deleteFiles')
        .mockImplementation(() => {
          calls.push('delete-files');
          return Promise.resolve(undefined);
        });

      const res = await service.removeManyFromRawIds('c1, c2');
      expect(res).toEqual({ success: true, count: 2 });
      expect(calls).toEqual(['db-remove', 'delete-files']);
      expect(deleteSpy).toHaveBeenCalledWith(['/a.svg', null, null, '/b.svg']);
    });

    it('throws NotFoundException when removeMany finds no records', async () => {
      categoryRepo.find.mockResolvedValue([]);
      await expect(service.removeMany(['missing-id'])).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
