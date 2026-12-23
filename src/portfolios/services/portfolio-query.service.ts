import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { capabilitiesForCourse } from 'src/courses/program-type';
import { Category } from 'src/entities/category.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { PortfolioGuide } from 'src/entities/portfolio-guide.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { FinalAssignmentService } from 'src/final_assignment/final_assignment.service';
import { Repository } from 'typeorm';
import {
  hasPassedQuizSet,
  mapCourseForPanel,
  mapPortfolioItemForPanel,
  selectQuizSyllabus,
} from '../mappers/portfolio.mapper';
import {
  FormCreatePageResult,
  FormEditViewData,
  MyPortfolioViewData,
  PortfolioCourseOption,
  PortfolioDetailViewData,
  PortfolioFragmentViewData,
  PortfolioPanelCourse,
  PortfolioPanelItem,
  PortfolioScoreRef,
  PortfolioSyllabusRef,
} from '../portfolios.types';

@Injectable()
export class PortfolioQueryService {
  constructor(
    @InjectRepository(Portofolios)
    private readonly portfolioRepository: Repository<Portofolios>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,

    @InjectRepository(CourseType)
    private readonly courseTypeRepository: Repository<CourseType>,

    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,

    @InjectRepository(PortfolioGuide)
    private readonly portfolioGuideRepository: Repository<PortfolioGuide>,

    private readonly finalAssignmentService: FinalAssignmentService,
  ) {}

  /**
   * Portfolio milik sebuah program, lengkap dengan penulisnya. Kolom dipilih
   * satu per satu karena panel mengirim datanya sebagai pulau JSON ke peramban.
   */
  async findByCourse(
    courseId: string,
    currentUserId?: string,
  ): Promise<PortfolioPanelItem[]> {
    if (!courseId) {
      return [];
    }

    const items = await this.portfolioRepository
      .createQueryBuilder('portfolio')
      .leftJoinAndSelect('portfolio.user', 'user')
      .leftJoinAndSelect('portfolio.course', 'course')
      .leftJoinAndSelect('course.category', 'category')
      .leftJoinAndSelect('course.courseType', 'courseType')
      .leftJoinAndSelect('course.technologies', 'technology')
      .select([
        'portfolio.id',
        'portfolio.title',
        'portfolio.description',
        'portfolio.link',
        'portfolio.content',
        'portfolio.contentHtml',
        'portfolio.image',
        'portfolio.createdAt',
        'user.id',
        'user.username',
        'user.email',
        'user.profile',
        'course.id',
        'course.name',
        'course.startEnd',
        'course.month',
        'course.programType',
        'category.id',
        'category.name',
        'courseType.id',
        'courseType.nameClassesType',
        'technology.id',
        'technology.name',
        'technology.svg',
        'technology.imgUrl',
      ])
      .where('course.id = :courseId', { courseId })
      .orderBy('portfolio.createdAt', 'DESC')
      .getMany();

    return items.map((item) => mapPortfolioItemForPanel(item, currentUserId));
  }

  /**
   * Program untuk kepala panel: nama program yang sedang dibuka, tipenya,
   * dan kategorinya.
   */
  async findCourseForPortfolio(
    courseId: string,
  ): Promise<PortfolioPanelCourse | null> {
    if (!courseId) {
      return null;
    }

    const course = await this.courseRepository
      .createQueryBuilder('course')
      .leftJoinAndSelect('course.category', 'category')
      .leftJoinAndSelect('course.courseType', 'courseType')
      .select([
        'course.id',
        'course.name',
        'course.startEnd',
        'course.month',
        'course.programType',
        'category.id',
        'category.name',
        'courseType.id',
        'courseType.nameClassesType',
      ])
      .where('course.id = :courseId', { courseId })
      .getOne();

    return course ? mapCourseForPanel(course) : null;
  }

  async findEnrolledCourses(userId: string): Promise<Course[]> {
    if (!userId) return [];
    const userCourses = await this.userCourseRepository.find({
      where: { user: { id: userId } },
      relations: ['course'],
    });
    return userCourses
      .map((uc) => uc.course)
      .filter((c): c is Course => Boolean(c));
  }

  async findPortfolioByUserAndCourse(
    userId: string,
    courseId: string,
  ): Promise<Portofolios | null> {
    if (!userId || !courseId) return null;
    return await this.portfolioRepository.findOne({
      where: {
        user: { id: userId },
        course: { id: courseId },
      },
    });
  }

  async findCompletedCoursesWithoutPortfolio(
    userId: string,
  ): Promise<PortfolioCourseOption[]> {
    if (!userId) return [];
    const enrolledCourses = await this.findEnrolledCourses(userId);
    if (!enrolledCourses.length) return [];

    const userPortfolios = await this.portfolioRepository.find({
      where: { user: { id: userId } },
      relations: ['course'],
      select: {
        id: true,
        course: { id: true },
      },
    });
    const existingCourseIds = new Set(
      userPortfolios
        .map((p) => p.course?.id)
        .filter((id): id is string => Boolean(id)),
    );

    const availableCourses = enrolledCourses.filter(
      (course) => !existingCourseIds.has(course.id),
    );

    const completed = await Promise.all(
      availableCourses.map(async (course) => {
        const isCompleted = await this.hasCompletedLearning(userId, course.id);
        return isCompleted ? { value: course.id, label: course.name } : null;
      }),
    );

    return completed.filter(
      (item): item is PortfolioCourseOption => item !== null,
    );
  }

  async isEnrolledInCourse(
    userId: string,
    courseId?: string,
  ): Promise<boolean> {
    if (!courseId) {
      return false;
    }

    const count = await this.courseRepository
      .createQueryBuilder('course')
      .innerJoin(
        'course.userCourses',
        'userCourses',
        'userCourses.userId = :userId',
        { userId },
      )
      .where('course.id = :courseId', { courseId })
      .getCount();

    return count > 0;
  }

  /**
   * Tombol Create Portfolio hanya muncul saat student sudah menyelesaikan
   * seluruh pembelajaran di program itu.
   */
  async hasCompletedLearning(
    userId: string,
    courseId?: string,
  ): Promise<boolean> {
    if (!userId || !courseId) {
      return false;
    }

    const [course, userCourse] = await Promise.all([
      this.courseRepository.findOne({
        select: ['id', 'programType'],
        where: { id: courseId },
      }),
      this.userCourseRepository.findOne({
        where: {
          user: { id: userId },
          course: { id: courseId },
        },
      }),
    ]);

    if (!userCourse) {
      return false;
    }

    const isNonBootcamp = course?.programType === 'non_bootcamp';

    if (isNonBootcamp && !userCourse.progress) {
      const syllabuses = (await this.courseRepository.manager
        .getRepository('Syllabus')
        .find({
          where: { course: { id: courseId } },
          order: { syllabusNumber: 'ASC', createdAt: 'ASC' },
          relations: ['quiz'],
        })) as unknown as PortfolioSyllabusRef[];

      if (syllabuses.length > 0) {
        const quizSyllabus = selectQuizSyllabus(syllabuses);
        const quizzes = quizSyllabus?.quiz ?? [];

        if (quizzes.length === 0) {
          userCourse.progress = true;
          await this.userCourseRepository.save(userCourse);
        } else {
          const quizIds = quizzes.map((q) => q.id).filter(Boolean);
          const userScores = (await this.courseRepository.manager
            .getRepository('Score')
            .createQueryBuilder('score')
            .innerJoinAndSelect('score.quiz', 'quiz')
            .innerJoin('score.user', 'user')
            .where('quiz.id IN (:...quizIds)', { quizIds })
            .andWhere('user.id = :userId', { userId })
            .getMany()) as unknown as PortfolioScoreRef[];

          if (hasPassedQuizSet(quizzes, userScores)) {
            userCourse.progress = true;
            await this.userCourseRepository.save(userCourse);
          }
        }
      }
    }

    if (!userCourse.progress) {
      return false;
    }

    const needsFinalAssignment =
      course?.programType === 'bootcamp' || course?.programType === 'lpk';

    if (needsFinalAssignment) {
      const finalAssignment =
        await this.finalAssignmentService.findByCourse(courseId);
      if (!finalAssignment) {
        return false;
      }

      const submission = await this.finalAssignmentService.findSubmissionByUser(
        finalAssignment.id,
        userId,
      );
      if (!submission || submission.status !== 'approved') {
        return false;
      }
    }

    return true;
  }

  async getPortfolioGuide(courseId: string) {
    return this.portfolioGuideRepository.findOne({
      where: { course: { id: courseId } },
      relations: ['course'],
    });
  }

  async hasPortfolioForCourse(courseId: string): Promise<boolean> {
    if (!courseId) return false;
    const count = await this.portfolioRepository.count({
      where: { course: { id: courseId } },
    });
    return count > 0;
  }

  async findByUser(userId: string) {
    return await this.portfolioRepository.find({
      where: { user: { id: userId } },
      relations: [
        'course',
        'course.category',
        'course.courseType',
        'course.technologies',
      ],
    });
  }

  async findCategory() {
    return await this.categoryRepository.find();
  }

  async findCourseTypes() {
    return await this.courseTypeRepository.find();
  }

  async findCategoryMyPortfolio(userId: string) {
    return await this.categoryRepository.find({
      where: { courses: { userCourses: { user: { id: userId } } } },
    });
  }

  async findAll(
    page: number = 1,
    limit: number = 6,
    categoryId?: string,
    courseTypeId?: string,
  ) {
    const skip = (page - 1) * limit;

    const queryBuilder = this.portfolioRepository
      .createQueryBuilder('portfolio')
      .leftJoinAndSelect('portfolio.course', 'course')
      .leftJoinAndSelect('portfolio.user', 'user')
      .leftJoinAndSelect('course.category', 'category')
      .leftJoinAndSelect('course.courseType', 'courseType');

    if (categoryId) {
      queryBuilder.andWhere('category.id = :categoryId', { categoryId });
    }

    if (courseTypeId) {
      queryBuilder.andWhere('courseType.id = :courseTypeId', { courseTypeId });
    }

    const total = await queryBuilder.getCount();

    const items = await queryBuilder
      .skip(skip)
      .take(limit)
      .orderBy('portfolio.createdAt', 'DESC')
      .getMany();

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(portfolioId: string): Promise<Portofolios> {
    const portfolio = await this.portfolioRepository.findOne({
      where: { id: portfolioId },
      relations: ['course', 'course.category', 'course.technologies', 'user'],
    });
    if (!portfolio) {
      throw new NotFoundException('portfolio not found');
    }
    return portfolio;
  }

  /**
   * Satu-satunya cara controller boleh mengubah atau menghapus portfolio.
   * Relasi `user` sengaja tidak dimuat agar tidak ikut terbawa ke view.
   */
  async findOwnedOne(
    portfolioId: string,
    userId?: string,
  ): Promise<Portofolios> {
    if (!userId) {
      throw new ForbiddenException(
        'This portfolio belongs to another student. You can only change your own.',
      );
    }

    const portfolio = await this.portfolioRepository.findOne({
      where: { id: portfolioId, user: { id: userId } },
      relations: ['course', 'course.technologies'],
    });

    if (!portfolio) {
      throw new ForbiddenException(
        'This portfolio belongs to another student. You can only change your own.',
      );
    }

    return portfolio;
  }

  // ---------------------------------------------------------------------------
  // View-Model builders untuk PortfoliosController
  // ---------------------------------------------------------------------------

  async getMyPortfolioViewData(userId: string): Promise<MyPortfolioViewData> {
    const [category, courseType] = await Promise.all([
      this.findCategoryMyPortfolio(userId),
      this.findCourseTypes(),
    ]);
    return { category, courseType };
  }

  async resolveFormCreatePage(
    userId?: string,
    courseId?: string,
  ): Promise<FormCreatePageResult> {
    const isFromCourse = Boolean(courseId);
    let course: PortfolioPanelCourse | null = null;

    if (courseId) {
      if (userId) {
        const existing = await this.findPortfolioByUserAndCourse(
          userId,
          String(courseId),
        );
        if (existing) {
          return {
            status: 'redirect',
            redirectUrl: `/portfolio/formEdit/${existing.id}`,
          };
        }
      }
      course = await this.findCourseForPortfolio(String(courseId));
    }

    // Hanya program yang benar-benar sudah diselesaikan DAN belum memiliki
    // portfolio yang boleh dipilih saat create dari my portfolio.
    const courses =
      userId && !isFromCourse
        ? await this.findCompletedCoursesWithoutPortfolio(userId)
        : [];

    return {
      status: 'render',
      data: {
        isFromCourse,
        courseId,
        course,
        courses,
        bareShell: true,
      },
    };
  }

  async getFragmentData(
    userId?: string,
    courseId?: string,
  ): Promise<PortfolioFragmentViewData | null> {
    if (!userId || !courseId) {
      return null;
    }

    if (!(await this.isEnrolledInCourse(userId, courseId))) {
      return null;
    }

    const normalizedCourseId = String(courseId);
    const [canCreatePortfolio, course, items] = await Promise.all([
      this.hasCompletedLearning(userId, normalizedCourseId),
      this.findCourseForPortfolio(normalizedCourseId),
      this.findByCourse(normalizedCourseId, userId),
    ]);

    return {
      portfolioData: {
        currentUserId: userId,
        canCreatePortfolio,
        course,
        items,
      },
      layout: false,
    };
  }

  async getFormEditViewData(
    portfolioId: string,
    userId?: string,
    courseId?: string,
  ): Promise<FormEditViewData> {
    const portfolio = await this.findOwnedOne(portfolioId, userId);
    const isFromCourse = Boolean(courseId);
    const resolvedCourseId = courseId || portfolio.course?.id;

    return {
      portfolio,
      isFromCourse,
      courseId: resolvedCourseId,
      bareShell: true,
    };
  }

  async getDetailViewData(
    portfolioId: string,
    courseId?: string,
  ): Promise<PortfolioDetailViewData> {
    const portfolio = await this.findOne(portfolioId);
    const isFromCourse = Boolean(courseId);
    const resolvedCourseId = courseId || portfolio.course?.id;
    const courseCaps = capabilitiesForCourse(portfolio.course);

    return {
      portfolio,
      courseCaps,
      isFromCourse,
      courseId: resolvedCourseId,
      bareShell: true,
    };
  }
}
