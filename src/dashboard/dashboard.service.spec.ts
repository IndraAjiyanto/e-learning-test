import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let service: DashboardService;

  beforeEach(() => {
    service = Object.create(DashboardService.prototype) as DashboardService;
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

    expect(Reflect.set(service, 'courseRepository', courseRepository)).toBe(
      true,
    );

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

    expect(Reflect.set(service, 'alumniRepository', alumniRepository)).toBe(
      true,
    );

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

    expect(Reflect.set(service, 'portfolioRepository', portfolioRepository)).toBe(
      true,
    );

    await service.findPortfolio({ role: 'HACKER', page: 1, limit: 6 });

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'LOWER(CAST(courseType.type AS text)) = :role',
      { role: 'hacker' },
    );
  });
});
