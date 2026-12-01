jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_5_MINUTES: '*/5 * * * *' },
}));

import { UserActivityService } from './user-activity.service';

describe('UserActivityService dashboard metrics', () => {
  let service: UserActivityService;

  beforeEach(() => {
    service = Object.create(
      UserActivityService.prototype,
    ) as UserActivityService;
  });

  it('counts admin and super admin accounts in platform metrics', async () => {
    const userRepository = {
      count: jest
        .fn()
        .mockResolvedValueOnce(12)
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(2),
    };
    const userCourseRepository = {
      query: jest.fn().mockResolvedValue([{ count: 8 }]),
    };
    const portfolioRepository = { count: jest.fn().mockResolvedValue(5) };

    Reflect.set(service, 'userRepository', userRepository);
    Reflect.set(service, 'userCourseRepository', userCourseRepository);
    Reflect.set(service, 'portfolioRepository', portfolioRepository);

    await expect(service.getPlatformMetrics()).resolves.toEqual({
      totalRegisteredUsers: 12,
      totalEnrolledUsers: 8,
      totalPortfolios: 5,
      totalAdmins: 3,
      totalSuperAdmins: 2,
    });

    expect(userRepository.count).toHaveBeenNthCalledWith(2, {
      where: { role: 'admin' },
    });
    expect(userRepository.count).toHaveBeenNthCalledWith(3, {
      where: { role: 'super_admin' },
    });
  });

  it('returns the top six enrolled courses for each category', async () => {
    const results = [
      {
        id: 'course-a',
        name: 'Program A',
        categoryId: 'category-a',
        categoryName: 'Category A',
        userCount: 9,
        quota: 20,
        categoryMax: 9,
        rank: 1,
      },
      {
        id: 'course-a2',
        name: 'Program A2',
        categoryId: 'category-a',
        categoryName: 'Category A',
        userCount: 5,
        quota: 10,
        categoryMax: 9,
        rank: 2,
      },
      {
        id: 'course-b',
        name: 'Program B',
        categoryId: 'category-b',
        categoryName: 'Category B',
        userCount: '4',
        quota: null,
        categoryMax: 4,
        rank: 1,
      },
    ];
    const courseRepository = {
      query: jest.fn().mockResolvedValue(results),
    };
    Reflect.set(service, 'courseRepository', courseRepository);

    await expect(service.getTopCourses()).resolves.toEqual([
      {
        id: 'course-a',
        name: 'Program A',
        categoryId: 'category-a',
        categoryName: 'Category A',
        userCount: 9,
        quota: 20,
        percentage: 100,
        rank: 1,
      },
      {
        id: 'course-a2',
        name: 'Program A2',
        categoryId: 'category-a',
        categoryName: 'Category A',
        userCount: 5,
        quota: 10,
        percentage: 56,
        rank: 2,
      },
      {
        id: 'course-b',
        name: 'Program B',
        categoryId: 'category-b',
        categoryName: 'Category B',
        userCount: 4,
        quota: null,
        percentage: 100,
        rank: 1,
      },
    ]);

    expect(courseRepository.query).toHaveBeenCalledWith(
      expect.stringContaining('PARTITION BY "categoryId"'),
      [6],
    );
    expect(courseRepository.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE category_rank <= $1'),
      [6],
    );
  });
});
