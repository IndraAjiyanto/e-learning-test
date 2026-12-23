import {
  corporateTrainingFaqs,
  corporateTrainingPrograms,
} from './corporate-training.data';
import { DashboardService } from './dashboard.service';
import { DashboardQueryService } from './services/dashboard-query.service';
import { DashboardViewService } from './services/dashboard-view.service';

describe('DashboardService', () => {
  let service: DashboardService;
  let queryService: DashboardQueryService;
  let viewService: DashboardViewService;

  beforeEach(() => {
    queryService = Object.create(
      DashboardQueryService.prototype,
    ) as DashboardQueryService;
    viewService = new DashboardViewService(queryService);
    service = new DashboardService(queryService, viewService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('orders a user My Learning list by enrollment time before pagination', async () => {
    const queryBuilder = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      loadRelationCountAndMap: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const courseRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    };

    expect(
      Reflect.set(queryService, 'courseRepository', courseRepository),
    ).toBe(true);

    await service.findCoursesPaginated({
      userId: 'user-id',
      page: 1,
      limit: 6,
    });

    expect(queryBuilder.orderBy).toHaveBeenCalledWith(
      'userCourses.enrolledAt',
      'DESC',
    );
    expect(queryBuilder.addOrderBy).toHaveBeenCalledWith(
      'course.createdAt',
      'DESC',
    );
  });

  it('counts all alumni records across all pages', async () => {
    const alumniRepository = {
      count: jest.fn().mockResolvedValue(42),
    };

    expect(
      Reflect.set(queryService, 'alumniRepository', alumniRepository),
    ).toBe(true);

    const total = await service.countAlumni();

    expect(total).toBe(42);
    expect(alumniRepository.count).toHaveBeenCalledTimes(1);
  });

  it('filters portfolios by the course type role', async () => {
    const queryBuilder = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const portfolioRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    };

    expect(
      Reflect.set(queryService, 'portfolioRepository', portfolioRepository),
    ).toBe(true);

    await service.findPortfolio({ role: 'HACKER', page: 1, limit: 6 });

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'LOWER(CAST(courseType.type AS text)) = :role',
      { role: 'hacker' },
    );
  });

  it('whitelists course status and normalizes pagination in filterCourses', async () => {
    const findCoursesPaginated = jest
      .spyOn(queryService, 'findCoursesPaginated')
      .mockResolvedValue({ data: [], total: 13 });

    const result = await service.filterCourses({
      userId: '',
      status: 'false',
      page: '-2',
      limit: '99',
    });

    expect(findCoursesPaginated).toHaveBeenCalledWith({
      userId: undefined,
      category: undefined,
      courseType: undefined,
      method: undefined,
      search: undefined,
      status: undefined,
      page: 1,
      limit: 50,
    });
    expect(result).toEqual({
      data: [],
      totalItems: 13,
      totalPages: 1,
      currentPage: 1,
    });
  });

  it('redirects super_admin and admin on resolveDashboardHomePage without querying DB', async () => {
    const findFAQ = jest.spyOn(queryService, 'findFAQ');

    await expect(
      service.resolveDashboardHomePage('super_admin'),
    ).resolves.toEqual({ status: 'redirect', redirectUrl: '/information' });
    await expect(service.resolveDashboardHomePage('admin')).resolves.toEqual({
      status: 'redirect',
      redirectUrl: '/program',
    });
    expect(findFAQ).not.toHaveBeenCalled();
  });

  it('filters Free Program gallery items on resolveDashboardHomePage', async () => {
    jest.spyOn(queryService, 'findFAQ').mockResolvedValue([]);
    jest
      .spyOn(queryService, 'findCategories')
      .mockResolvedValue([{ id: 'c1', name: 'Bootcamp' }] as never);
    jest.spyOn(queryService, 'findAllAlumni').mockResolvedValue([]);
    jest.spyOn(queryService, 'findCategoryPartners').mockResolvedValue([]);
    jest.spyOn(queryService, 'findAllBenefits').mockResolvedValue([]);
    jest.spyOn(queryService, 'findAbout').mockResolvedValue([]);
    jest.spyOn(queryService, 'findAllGallery').mockResolvedValue([
      { id: 'g1', category: { type: 'Paid Program', name: 'Bootcamp' } },
      { id: 'g2', category: { type: 'Free Program', name: 'Mini' } },
      { id: 'g3', category: { type: 'Special Program', name: 'free program' } },
    ] as never);
    jest.spyOn(queryService, 'findAllPartners').mockResolvedValue([]);

    const result = await service.resolveDashboardHomePage('user');

    expect(result.status).toBe('render');
    if (result.status === 'render') {
      expect(result.data.gallery.map((g) => g.id)).toEqual(['g1']);
      expect(result.data.programs).toBe(result.data.category);
    }
  });

  it('clamps limit on getAlumniPopup', async () => {
    const findRandomAlumni = jest
      .spyOn(queryService, 'findRandomAlumni')
      .mockResolvedValue([]);

    await service.getAlumniPopup('999');
    expect(findRandomAlumni).toHaveBeenCalledWith(20);

    await service.getAlumniPopup(undefined);
    expect(findRandomAlumni).toHaveBeenCalledWith(8);
  });

  it('filters Free Program categories on getAlumniPageViewData', async () => {
    jest.spyOn(queryService, 'findCourses').mockResolvedValue([]);
    jest.spyOn(queryService, 'findCategories').mockResolvedValue([
      { id: '1', type: 'Paid Program' },
      { id: '2', type: 'Free Program' },
    ] as never);
    jest.spyOn(queryService, 'countAlumni').mockResolvedValue(15);

    const viewData = await service.getAlumniPageViewData();

    expect(viewData.kategoriList.map((c) => c.id)).toEqual(['1']);
    expect(viewData.totalAlumni).toBe(15);
  });

  it('returns static corporate training data alongside queried data', async () => {
    jest.spyOn(queryService, 'findAllBenefits').mockResolvedValue([]);
    jest.spyOn(queryService, 'findAllAlumni').mockResolvedValue([]);
    jest.spyOn(queryService, 'findAllGallery').mockResolvedValue([]);
    jest.spyOn(queryService, 'findFAQ').mockResolvedValue([]);
    jest.spyOn(queryService, 'findSocial').mockResolvedValue([]);
    jest.spyOn(queryService, 'findCategories').mockResolvedValue([]);
    jest.spyOn(queryService, 'findAllCategories').mockResolvedValue([]);
    jest.spyOn(queryService, 'findCourseTypes').mockResolvedValue([]);
    jest.spyOn(queryService, 'findCategoryPartners').mockResolvedValue([]);
    jest.spyOn(queryService, 'findAllPartners').mockResolvedValue([]);

    const viewData = await service.getCorporateTrainingViewData();

    expect(viewData.corporateTrainingPrograms).toBe(corporateTrainingPrograms);
    expect(viewData.corporateTrainingFaqs).toBe(corporateTrainingFaqs);
  });
});
