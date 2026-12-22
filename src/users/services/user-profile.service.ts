import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  capabilitiesForCourse,
  certificateTemplateForCourse,
} from 'src/courses/program-type';
import { Certificates } from 'src/entities/certificate.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { CourseTypeEnum } from 'src/entities/types/course-type-enum';
import { User } from 'src/entities/user.entity';
import {
  dedupeCourseCategories,
  dedupeCourseTypes,
  PROGRAM_PROFILE_SECTIONS,
} from '../mappers/user.mapper';
import { UserAccountService } from './user-account.service';

@Injectable()
export class UserProfileService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Portofolios)
    private readonly portfolioRepository: Repository<Portofolios>,
    @InjectRepository(Logbook)
    private readonly logbookRepository: Repository<Logbook>,
    @InjectRepository(Certificates)
    private readonly certificateRepository: Repository<Certificates>,
    @InjectRepository(CourseType)
    private readonly courseTypeRepository: Repository<CourseType>,
    private readonly accountService: UserAccountService,
  ) {}

  async findWithCourses(userId: string): Promise<User | null> {
    return await this.userRepository.findOne({
      where: { id: userId },
      relations: {
        userCourses: {
          course: {
            category: true,
            courseType: true,
            weeks: true,
          },
        },
      },
    });
  }

  async findPortfolio(userId: string) {
    return await this.portfolioRepository.find({
      where: { user: { id: userId } },
      relations: [
        'course',
        'course.courseType',
        'course.category',
        'course.technologies',
      ],
      select: {
        id: true,
        title: true,
        description: true,
        link: true,
        image: true,
        createdAt: true,
        course: {
          id: true,
          name: true,
          programType: true,
          courseType: {
            id: true,
            nameClassesType: true,
            type: true,
          },
          category: {
            id: true,
            name: true,
          },
          technologies: {
            id: true,
            name: true,
            svg: true,
            imgUrl: true,
          },
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  async findPortfolioTypeOptions(): Promise<CourseTypeEnum[]> {
    const courseTypes = await this.courseTypeRepository.find({
      select: { type: true },
    });

    return [
      ...new Set(
        courseTypes
          .map(({ type }) => type)
          .filter((type): type is CourseTypeEnum => Boolean(type)),
      ),
    ];
  }

  async findCertificateCourseIds(userId: string): Promise<string[]> {
    const raw = await this.certificateRepository
      .createQueryBuilder('c')
      .select('c.courseId', 'courseId')
      .where('c.userId = :userId', { userId })
      .getRawMany<{ courseId: string | null }>();
    return raw
      .map((r) => r.courseId)
      .filter((courseId): courseId is string => Boolean(courseId));
  }

  async findCompletedCoursesByUser(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: [
        'userCourses',
        'userCourses.course',
        'userCourses.course.category',
      ],
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const completedCourses = user.userCourses.filter(
      (uc) =>
        uc.progress === true && uc.course && uc.course.process === 'approved',
    );
    return { userCourses: completedCourses };
  }

  async findAllLogbooks(userId: string) {
    return await this.logbookRepository.find({
      where: { user: { id: userId } },
      relations: ['session', 'session.weeks', 'session.weeks.course'],
      select: {
        id: true,
        activity: true,
        activityDetails: true,
        obstacles: true,
        documentation: true,
        process: true,
        createdAt: true,
        session: {
          id: true,
          weeks: {
            id: true,
            course: {
              id: true,
              name: true,
            },
          },
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Statistik untuk tab Dashboard student.
   */
  async getDashboardData(userId: string) {
    const userWithCourses = await this.userRepository.findOne({
      where: { id: userId },
      relations: [
        'userCourses',
        'userCourses.course',
        'userCourses.course.category',
        'userCourses.course.courseType',
      ],
    });

    const userCourses = userWithCourses?.userCourses ?? [];
    const ongoingCourses = userCourses
      .filter((uc) => !uc.progress)
      .map((userCourse, index) => ({ userCourse, index }))
      .sort((a, b) => {
        const aEnrolledAt = a.userCourse.enrolledAt?.getTime() ?? -Infinity;
        const bEnrolledAt = b.userCourse.enrolledAt?.getTime() ?? -Infinity;
        return bEnrolledAt - aEnrolledAt || a.index - b.index;
      })
      .map(({ userCourse }) => userCourse);
    const completedCourses = userCourses.filter((uc) => uc.progress);

    const certificatesCount = await this.certificateRepository.count({
      where: { user: { id: userId } },
    });

    const totalCourses = userCourses.length;
    const completionPercent = totalCourses
      ? Math.round((completedCourses.length / totalCourses) * 100)
      : 0;

    const compositionCounts = new Map<string, number>();
    for (const uc of userCourses) {
      const label =
        uc.course?.courseType?.nameClassesType?.trim() ||
        uc.course?.category?.name?.trim() ||
        'Uncategorised';
      compositionCounts.set(label, (compositionCounts.get(label) ?? 0) + 1);
    }
    const programComposition = [...compositionCounts.entries()]
      .map(([label, count]) => ({
        label,
        count,
        percent: totalCourses ? Math.round((count / totalCourses) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    return {
      ongoingCourses,
      programComposition,
      dashboardStats: {
        ongoingCount: ongoingCourses.length,
        completedCount: completedCourses.length,
        totalCount: totalCourses,
        completionPercent,
        certificatesCount,
      },
    };
  }

  async getProfilePageData(
    userId: string,
    query?: { courseId?: unknown; tab?: unknown },
  ) {
    const user = await this.accountService.findOne(userId);
    if (!user) {
      return null;
    }

    const hasBiodata = Boolean(user.biodata?.fullName?.trim());

    if (user.role === 'admin' || user.role === 'super_admin') {
      return {
        user,
        hasBiodata,
        initialSection: 'profile',
        bareShell: true,
      };
    }

    const requestedCourseId =
      typeof query?.courseId === 'string' ? query.courseId : '';
    let initialSection =
      typeof query?.tab === 'string' && query.tab ? query.tab : 'dashboard';

    const isProgramSec =
      (PROGRAM_PROFILE_SECTIONS as readonly string[]).includes(
        initialSection,
      ) || Boolean(requestedCourseId);

    if (isProgramSec) {
      const [userWithCourses, logbooks, portfolio, certificateCourseIds] =
        await Promise.all([
          this.findWithCourses(userId),
          this.findAllLogbooks(userId),
          this.findPortfolio(userId),
          this.findCertificateCourseIds(userId),
        ]);

      const portfolioCourseIds = portfolio
        .map((item) => item.course?.id)
        .filter((courseId): courseId is string => Boolean(courseId));
      const course = (userWithCourses?.userCourses ?? []).map(
        (uc) => uc.course,
      );
      const certificateTemplates = Object.fromEntries(
        course.map((item) => [item.id, certificateTemplateForCourse(item)]),
      );
      const category = dedupeCourseCategories(course);
      const courseType = dedupeCourseTypes(course);
      const activeCourse =
        course.find((c) => c.id === requestedCourseId) ??
        (initialSection === 'certificate'
          ? course.find(
              (c) =>
                certificateCourseIds.includes(c.id) ||
                portfolioCourseIds.includes(c.id),
            )
          : null) ??
        course[0] ??
        null;
      const stats = null;
      const activeCourseCompleted = Boolean(
        userWithCourses?.userCourses?.find(
          (uc) => uc.course?.id === activeCourse?.id && uc.progress,
        ),
      );
      const caps = capabilitiesForCourse(activeCourse);

      if (initialSection === 'portfolio' && requestedCourseId) {
        initialSection = 'course-portfolio';
      }
      if (
        initialSection === 'assignment' &&
        !caps.finalAssignment &&
        caps.structure !== 'weeks'
      ) {
        initialSection = 'dashboard';
      }

      const programCaps = Object.fromEntries(
        course.map((c) => [c.id, capabilitiesForCourse(c)]),
      );

      return {
        user,
        userWithCourses,
        logbooks,
        portfolio,
        portfolioCourseIds,
        certificateCourseIds,
        hasBiodata,
        certificateTemplates,
        course,
        category,
        courseType,
        initialSection,
        stats,
        activeCourse,
        activeCourseCompleted,
        caps,
        programCaps,
        bareShell: true,
      };
    }

    if (initialSection === 'dashboard') {
      const [userWithCourses, dbData, portfolio] = await Promise.all([
        this.findWithCourses(userId),
        this.getDashboardData(userId),
        this.findPortfolio(userId),
      ]);

      const course = (userWithCourses?.userCourses ?? []).map(
        (uc) => uc.course,
      );
      const certificateTemplates = Object.fromEntries(
        course.map((item) => [item.id, certificateTemplateForCourse(item)]),
      );
      const programCaps = Object.fromEntries(
        course.map((c) => [c.id, capabilitiesForCourse(c)]),
      );
      const activeCourse = course[0] ?? null;
      const caps = capabilitiesForCourse(activeCourse);

      return {
        user,
        hasBiodata,
        userWithCourses,
        course,
        certificateTemplates,
        programCaps,
        activeCourse,
        caps,
        initialSection,
        dashboardStats: dbData.dashboardStats,
        ongoingCourses: dbData.ongoingCourses,
        programComposition: dbData.programComposition,
        portfolio,
        bareShell: true,
      };
    }

    const userWithCourses = await this.findWithCourses(userId);
    const course = (userWithCourses?.userCourses ?? []).map((uc) => uc.course);
    const certificateTemplates = Object.fromEntries(
      course.map((item) => [item.id, certificateTemplateForCourse(item)]),
    );
    const programCaps = Object.fromEntries(
      course.map((c) => [c.id, capabilitiesForCourse(c)]),
    );
    const activeCourse = course[0] ?? null;
    const caps = capabilitiesForCourse(activeCourse);

    return {
      user,
      hasBiodata,
      userWithCourses,
      course,
      certificateTemplates,
      programCaps,
      activeCourse,
      caps,
      initialSection,
      dashboardStats: null,
      ongoingCourses: [],
      programComposition: [],
      portfolio: [],
      bareShell: true,
    };
  }

  async getDashboardFragmentData(userId: string) {
    const [
      user,
      { dashboardStats, ongoingCourses, programComposition },
      portfolio,
      userWithCourses,
    ] = await Promise.all([
      this.accountService.findOne(userId),
      this.getDashboardData(userId),
      this.findPortfolio(userId),
      this.findWithCourses(userId),
    ]);

    return {
      user,
      dashboardStats,
      ongoingCourses,
      programComposition,
      portfolio,
      userWithCourses,
    };
  }

  async getPasswordViewData(currentUser?: { id?: string } | null) {
    const loadedUser = currentUser?.id
      ? await this.accountService.findOne(currentUser.id)
      : undefined;

    return {
      user: loadedUser ?? currentUser,
      hasPassword: Boolean(loadedUser?.password),
    };
  }

  async getLearningFragmentData(userId: string) {
    const userWithCourses = await this.findWithCourses(userId);
    const course = (userWithCourses?.userCourses ?? []).map((uc) => uc.course);

    return {
      category: dedupeCourseCategories(course),
      courseType: dedupeCourseTypes(course),
    };
  }

  async getPortfolioFragmentData(userId: string) {
    const [portfolio, userWithCourses, portfolioTypeOptions] =
      await Promise.all([
        this.findPortfolio(userId),
        this.findWithCourses(userId),
        this.findPortfolioTypeOptions(),
      ]);

    return {
      portfolio,
      portfolioTypeOptions,
      userWithCourses,
    };
  }
}
