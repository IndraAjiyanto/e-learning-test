import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import * as fs from 'fs/promises';
import * as path from 'path';
import { CreateCoursesDto } from '../dto/create-courses.dto';
import { UpdateCoursesDto } from '../dto/update-courses.dto';
import { capabilitiesFor } from '../program-type';
import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { Category } from 'src/entities/category.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Technology } from 'src/entities/technology.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { Mentorings } from 'src/entities/mentoring.entity';
import { PortfolioGuide } from 'src/entities/portfolio-guide.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { FinalAssignment } from 'src/entities/final_assignment.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { MentorLogbook } from 'src/entities/mentor_logbook.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { Payment } from 'src/entities/payment.entity';
import { Registration } from 'src/entities/registration.entity';
import {
  CourseStatus,
  COURSE_STATUSES,
} from 'src/entities/types/course-status';
import { isValidHttpUrl, isMapsLocationUrl } from 'src/common/utils/url.util';

@Injectable()
export class CourseAdminService {
  constructor(
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(PortfolioGuide)
    private readonly portfolioGuideRepository: Repository<PortfolioGuide>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    @InjectRepository(CourseType)
    private readonly courseTypeRepository: Repository<CourseType>,
    @InjectRepository(Technology)
    private readonly technologiesRepository: Repository<Technology>,
    @InjectRepository(Weeks)
    private readonly weeksRepository: Repository<Weeks>,
    @InjectRepository(WeekProgress)
    private readonly weekProgressRepository: Repository<WeekProgress>,
    @InjectRepository(Mentorings)
    private readonly mentoringRepository: Repository<Mentorings>,
    @InjectRepository(Syllabus)
    private readonly syllabusRepository: Repository<Syllabus>,
    @InjectRepository(FinalAssignment)
    private readonly finalAssignmentRepository: Repository<FinalAssignment>,
    @InjectRepository(Logbook)
    private readonly logbookRepository: Repository<Logbook>,
    @InjectRepository(MentorLogbook)
    private readonly mentorLogbookRepository: Repository<MentorLogbook>,
    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(Registration)
    private readonly registrationRepository: Repository<Registration>,
  ) {}

  async findOne(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: [
        'category',
        'courseType',
        'technologies',
        'mentorings',
        'mentorings.user',
        'userCourses',
      ],
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }
    return course;
  }

  async findOneAdminCourse(courseId: string) {
    return await this.courseRepository.findOne({
      where: { id: courseId },
      relations: [
        'category',
        'courseType',
        'technologies',
        'mentorings',
        'mentorings.user',
        'userCourses',
      ],
    });
  }

  async create(createCourseDto: CreateCoursesDto) {
    if (!createCourseDto.image || createCourseDto.image.trim() === '') {
      throw new BadRequestException('Image file is required');
    }
    if (
      createCourseDto.quota !== undefined &&
      createCourseDto.quota !== null &&
      createCourseDto.quota <= 0
    ) {
      throw new BadRequestException('Program quota must be greater than 0');
    }
    if (createCourseDto.group && !isValidHttpUrl(createCourseDto.group)) {
      throw new BadRequestException(
        'Group link must be a valid URL (http/https)',
      );
    }
    if (createCourseDto.locationLink) {
      if (!isMapsLocationUrl(createCourseDto.locationLink)) {
        throw new BadRequestException(
          'Link location must be a valid Maps URL (Google Maps, OpenStreetMap, Waze, Apple Maps)',
        );
      }
    }

    const category = await this.categoryRepository.findOne({
      where: { id: createCourseDto.categoryId },
    });
    if (!category) {
      throw new NotFoundException('category not Found');
    }

    let courseType: CourseType | null = null;
    if (createCourseDto.courseTypeId) {
      courseType = await this.courseTypeRepository.findOne({
        where: { id: createCourseDto.courseTypeId },
      });
      if (!courseType) {
        throw new NotFoundException('type program not Found');
      }
    }

    let technologies: Technology[] = [];
    if (
      createCourseDto.technologiesIds &&
      createCourseDto.technologiesIds.length > 0
    ) {
      technologies = await this.technologiesRepository.findBy({
        id: In(createCourseDto.technologiesIds),
      });
    }

    const {
      endDate,
      mentoringsId: _mentoringsId,
      mentoringsIds: _mentoringsIds,
      technologiesIds: _technologiesIds,
      categoryId: _categoryId,
      courseTypeId: _courseTypeId,
      ...restDto
    } = createCourseDto;

    const course = this.courseRepository.create({
      ...restDto,
      time_start:
        createCourseDto.time_start && createCourseDto.time_start.trim() !== ''
          ? createCourseDto.time_start.trim()
          : null,
      time_end:
        createCourseDto.time_end && createCourseDto.time_end.trim() !== ''
          ? createCourseDto.time_end.trim()
          : null,
      startDate: createCourseDto.startDate
        ? new Date(createCourseDto.startDate)
        : null,
      startEnd: endDate ? new Date(endDate) : null,
      start_registration: createCourseDto.start_registration
        ? new Date(createCourseDto.start_registration)
        : undefined,
      date_registration: createCourseDto.date_registration
        ? new Date(createCourseDto.date_registration)
        : undefined,
      category,
      courseType: courseType ?? undefined,
      technologies,
    });
    return await this.courseRepository.save(course);
  }

  async ensureSyllabusContainer(course: Course): Promise<Weeks | null> {
    if (capabilitiesFor(course.programType).structure !== 'syllabus') {
      return null;
    }
    const existing = await this.weeksRepository.findOne({
      where: { course: { id: course.id } },
      order: { weekNumber: 'ASC' },
    });
    if (existing) return existing;

    const container = this.weeksRepository.create({
      weekNumber: 1,
      description: course.name,
      isFinal: true,
      course,
    });
    return await this.weeksRepository.save(container);
  }

  async createMentoring(userId: string | string[], courseId: string) {
    if (Array.isArray(userId)) {
      return await this.syncMentorings(userId, courseId);
    }

    const user = await this.userRepository.findOne({
      where: { id: userId, role: 'admin' },
    });
    if (!user) {
      throw new NotFoundException('User not Found');
    }

    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });
    if (!course) {
      throw new NotFoundException('Program not Found');
    }

    const existing = await this.mentoringRepository.findOne({
      where: { course: { id: courseId }, user: { id: userId } },
    });
    if (existing) {
      return existing;
    }

    const mentorings = this.mentoringRepository.create({
      course,
      user,
    });
    return await this.mentoringRepository.save(mentorings);
  }

  async syncMentorings(userIds: string[], courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['mentorings', 'mentorings.user'],
    });

    if (!course) {
      throw new NotFoundException('Program not Found');
    }

    const uniqueUserIds = [...new Set(userIds.filter(Boolean))];
    const currentMentorings = course.mentorings || [];

    const toRemove = currentMentorings.filter(
      (m) => !m.user || !uniqueUserIds.includes(m.user.id),
    );
    if (toRemove.length > 0) {
      await this.mentoringRepository.remove(toRemove);
    }

    const existingUserIds = currentMentorings
      .map((m) => m.user?.id)
      .filter(Boolean);
    const toAddUserIds = uniqueUserIds.filter(
      (id) => !existingUserIds.includes(id),
    );

    if (toAddUserIds.length > 0) {
      const users = await this.userRepository.find({
        where: { id: In(toAddUserIds), role: 'admin' },
      });
      const toCreate = users.map((user) =>
        this.mentoringRepository.create({
          course,
          user,
        }),
      );
      if (toCreate.length > 0) {
        await this.mentoringRepository.save(toCreate);
      }
    }

    return await this.mentoringRepository.find({
      where: { course: { id: courseId } },
      relations: ['user'],
    });
  }

  async updateMentoring(userId: string | string[], courseId: string) {
    if (Array.isArray(userId)) {
      return await this.syncMentorings(userId, courseId);
    }
    return await this.syncMentorings([userId], courseId);
  }

  async findMentoring() {
    return await this.userRepository.find({ where: { role: 'admin' } });
  }

  async findCourseByMentoring(userId: string) {
    return await this.courseRepository.find({
      where: { mentorings: { user: { id: userId } } },
      relations: ['userCourses', 'category', 'courseType'],
    });
  }

  async findCourseMentoring(courseId: string) {
    return await this.userRepository.findOne({
      where: { mentoring: { course: { id: courseId } } },
    });
  }

  async findUser() {
    return await this.userRepository.find({ where: { role: 'user' } });
  }

  async findStudent(id: string) {
    return await this.userRepository.find({
      where: { userCourses: { course: { id } } },
    });
  }

  async findCourseUsers(courseId: string) {
    return await this.userCourseRepository.find({
      where: { course: { id: courseId } },
      relations: ['user'],
    });
  }

  async findCourseWeeks(courseId: string) {
    const weeks = await this.weeksRepository.find({
      where: { course: { id: courseId } },
      order: { weekNumber: 'ASC' },
      relations: ['session'],
    });

    if (weeks.length === 0) {
      return [];
    }

    const completedWeekProgresses = await this.weekProgressRepository
      .createQueryBuilder('wp')
      .select('wp.weekId', 'weekId')
      .where('wp.weekId IN (:...weekIds)', {
        weekIds: weeks.map((w) => w.id),
      })
      .andWhere('wp.quiz = :quiz', { quiz: true })
      .groupBy('wp.weekId')
      .getRawMany<{ weekId: string }>();

    const completedWeekIds = new Set(
      completedWeekProgresses.map((item) => item.weekId),
    );

    return weeks.map((w) => ({
      ...w,
      hasCompletedUser: completedWeekIds.has(w.id),
    }));
  }

  async findMentorLogbook(courseId: string) {
    return await this.mentorLogbookRepository.find({
      where: { session: { weeks: { course: { id: courseId } } } },
      relations: [
        'session',
        'session.weeks',
        'session.weeks.course',
        'session.weeks.course.mentors',
        'session.weeks.course.courseType',
        'session.weeks.course.category',
        'user',
      ],
      select: {
        id: true,
        activity: true,
        activityDetail: true,
        documentation: true,
        obstacle: true,
        createdAt: true,
        user: {
          username: true,
          email: true,
          profile: true,
        },
        session: {
          sessionOrder: true,
          weeks: {
            weekNumber: true,
            course: {
              name: true,
              mentors: { name: true },
              category: { name: true },
              courseType: { nameClassesType: true },
            },
          },
        },
      },
    });
  }

  async findLogBookUser(courseId: string) {
    return await this.logbookRepository.find({
      where: { session: { weeks: { course: { id: courseId } } } },
      relations: [
        'user',
        'session',
        'session.weeks',
        'session.weeks.course',
        'session.weeks.course.mentors',
        'session.weeks.course.courseType',
        'session.weeks.course.category',
      ],
      select: {
        id: true,
        activity: true,
        activityDetails: true,
        documentation: true,
        process: true,
        obstacles: true,
        otherDocumentation: true,
        createdAt: true,
        user: {
          username: true,
          email: true,
          profile: true,
        },
        session: {
          sessionOrder: true,
          weeks: {
            weekNumber: true,
            course: {
              name: true,
              mentors: { name: true },
              category: { name: true },
              courseType: { nameClassesType: true },
            },
          },
        },
      },
    });
  }

  async findPaginatedCourses(params: {
    search?: string;
    alphabet?: string;
    status?: string;
    process?: string;
    mentor?: string;
    category?: string;
    page: number;
    limit: number;
    userId?: string;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 10));

    const query = this.courseRepository
      .createQueryBuilder('course')
      .leftJoinAndSelect('course.category', 'category')
      .leftJoinAndSelect('course.userCourses', 'userCourses')
      .leftJoinAndSelect('course.mentorings', 'mentorings')
      .leftJoin('mentorings.user', 'mentorUser')
      .addSelect(['mentorUser.id', 'mentorUser.username', 'mentorUser.profile'])
      .orderBy('course.createdAt', 'DESC');

    if (params.userId) {
      query
        .innerJoin('course.mentorings', 'm')
        .andWhere('m.userId = :userId', { userId: params.userId });
    }

    if (params.mentor) {
      query
        .innerJoin('course.mentorings', 'filterMentoring')
        .andWhere('filterMentoring.userId = :mentorUserId', {
          mentorUserId: params.mentor,
        });
    }

    if (params.category) {
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          params.category,
        );
      if (isUuid) {
        query.andWhere('category.id = :categoryId', {
          categoryId: params.category,
        });
      } else {
        query.andWhere('category.name ILIKE :categoryName', {
          categoryName: params.category,
        });
      }
    }

    if (params.search) {
      query.andWhere(
        '(course.name ILIKE :search OR category.name ILIKE :search)',
        { search: `%${params.search}%` },
      );
    }

    if (params.alphabet) {
      query.andWhere('course.name ILIKE :alphabet', {
        alphabet: `${params.alphabet}%`,
      });
    }

    if (params.process) {
      if (params.process === 'accepted' || params.process === 'approved') {
        query.andWhere('course.process = :courseProcess', {
          courseProcess: 'approved',
        });
      } else if (params.process === 'pending' || params.process === 'process') {
        query.andWhere(
          '(course.process != :notApprovedProcess OR course.process IS NULL)',
          { notApprovedProcess: 'approved' },
        );
      } else {
        query.andWhere('course.process = :courseProcess', {
          courseProcess: params.process,
        });
      }
    }

    if (params.status) {
      if (params.status === 'accepted' || params.status === 'approved') {
        query.andWhere('course.process = :statusProcess', {
          statusProcess: 'approved',
        });
        query.andWhere(
          '(course.status != :excludeCompletedStatus OR course.status IS NULL)',
          { excludeCompletedStatus: 'done' },
        );
      } else if (params.status === 'pending' || params.status === 'process') {
        query.andWhere(
          '(course.process != :notApprovedStatusProcess OR course.process IS NULL)',
          { notApprovedStatusProcess: 'approved' },
        );
        query.andWhere(
          '(course.status != :excludeCompletedStatus OR course.status IS NULL)',
          { excludeCompletedStatus: 'done' },
        );
      } else {
        const statusList = params.status
          .split(',')
          .map((s) => s.trim())
          .filter((s) => Boolean(s) && s !== '__none__');

        if (statusList.length === 1) {
          if (statusList[0] === 'unlaunch') {
            query.andWhere(
              '(course.status = :status OR course.status IS NULL)',
              { status: 'unlaunch' },
            );
          } else {
            query.andWhere('course.status = :status', {
              status: statusList[0],
            });
          }
        } else if (statusList.length > 1) {
          if (statusList.includes('unlaunch')) {
            query.andWhere(
              '(course.status IN (:...statusList) OR course.status IS NULL)',
              { statusList },
            );
          } else {
            query.andWhere('course.status IN (:...statusList)', { statusList });
          }
        } else {
          query.andWhere('1 = 0');
        }
      }
    } else {
      query.andWhere(
        '(course.status != :excludeCompletedStatus OR course.status IS NULL)',
        { excludeCompletedStatus: 'done' },
      );
    }

    query.skip((page - 1) * limit).take(limit);

    const [data, total] = await query.getManyAndCount();
    return { data, total };
  }

  async findCoursePayments(courseId: string) {
    return await this.paymentRepository.find({
      where: { course: { id: courseId }, installment: IsNull() },
      relations: ['user', 'course', 'course.category', 'invoice'],
      order: { createdAt: 'DESC' },
    });
  }

  async findCourseRegistrations(courseId: string) {
    return await this.registrationRepository.find({
      where: { course: { id: courseId } },
      relations: [
        'user',
        'course',
        'course.category',
        'payment',
        'payment.invoice',
      ],
      select: {
        id: true,
        no: true,
        file: true,
        user_fullname: true,
        user_email: true,
        user_no: true,
        attend_program: true,
        current_status: true,
        referal_source: true,
        process: true,
        createdAt: true,
        user: {
          id: true,
          username: true,
          email: true,
          profile: true,
        },
        course: {
          id: true,
          name: true,
          category: { id: true, name: true },
        },
        payment: {
          id: true,
          process: true,
          no: true,
          file: true,
          invoice: {
            id: true,
            invoice_number: true,
            xendit_invoice_url: true,
            xendit_invoice_id: true,
            status: true,
            price: true,
            final_total: true,
            payment_method: true,
          },
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  async findCoursePaymentInstallments(courseId: string) {
    return await this.paymentRepository.find({
      where: { course: { id: courseId }, installment: Not(IsNull()) },
      relations: [
        'user',
        'course',
        'course.category',
        'installment',
        'invoice',
        'installmentPayments',
      ],
      select: {
        id: true,
        user_no: true,
        user_fullname: true,
        user_email: true,
        current_status: true,
        referalSource: true,
        process: true,
        file: true,
        no: true,
        dpPaidAt: true,
        pricing_snapshot: true,
        voucher_code: true,
        voucher_discount_total: true,
        createdAt: true,
        user: {
          id: true,
          username: true,
          email: true,
          profile: true,
        },
        course: {
          id: true,
          name: true,
          price: true,
          promo: true,
          category: { id: true, name: true },
        },
        installment: {
          id: true,
          month: true,
          downPayment: true,
          price: true,
          dueDates: true,
        },
        invoice: {
          id: true,
          invoice_number: true,
          price: true,
          subtotal: true,
          discount_amount: true,
          final_total: true,
          payment_method: true,
          xendit_invoice_id: true,
          xendit_invoice_url: true,
        },
        installmentPayments: {
          id: true,
          month: true,
          amount: true,
          discount_amount: true,
          status: true,
          file: true,
          xendit_invoice_id: true,
          xendit_invoice_url: true,
          paidAt: true,
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  async updatePortfolioGuide(courseId: string, content: unknown) {
    const course = await this.findOne(courseId);
    const guide =
      (await this.portfolioGuideRepository.findOne({
        where: { course: { id: courseId } },
      })) || this.portfolioGuideRepository.create({ course });

    let parsedContent: object | string | null = null;
    if (typeof content === 'string' && content.trim()) {
      const trimmed = content.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          parsedContent = JSON.parse(trimmed) as object;
        } catch {
          parsedContent = trimmed;
        }
      } else {
        parsedContent = trimmed;
      }
    } else if (content && typeof content === 'object') {
      parsedContent = content;
    }

    guide.content = parsedContent as object | null;
    return this.portfolioGuideRepository.save(guide);
  }

  async updateLaunch(courseId: string, updateCourseDto: UpdateCoursesDto) {
    const course = await this.findOne(courseId);
    if (!course) {
      throw new NotFoundException();
    }
    if (course.launch === true) {
      updateCourseDto.launch = false;
    } else if (course.launch === false) {
      updateCourseDto.launch = true;
    }
    Object.assign(course, updateCourseDto);
    return await this.courseRepository.save(course);
  }

  async updateProgramStatus(
    courseId: string,
    targetStatus: CourseStatus,
  ): Promise<Course> {
    const course = await this.findOne(courseId);
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    if (!COURSE_STATUSES.includes(targetStatus)) {
      throw new BadRequestException(
        `Status program "${targetStatus}" tidak valid.`,
      );
    }

    const currentStatus: CourseStatus =
      course.status || (course.launch ? 'launch' : 'unlaunch');

    const validTransitions: Record<CourseStatus, CourseStatus[]> = {
      unlaunch: ['launch'],
      launch: ['unlaunch', 'learning'],
      learning: ['done'],
      done: [],
    };

    if (
      currentStatus !== targetStatus &&
      !validTransitions[currentStatus]?.includes(targetStatus)
    ) {
      throw new BadRequestException(
        `Transisi status dari "${currentStatus}" ke "${targetStatus}" tidak diizinkan.`,
      );
    }

    course.status = targetStatus;
    course.launch = targetStatus === 'launch';

    return await this.courseRepository.save(course);
  }

  async toggleLaunch(courseId: string) {
    const course = await this.findOne(courseId);
    if (!course) {
      throw new NotFoundException('Program not found');
    }
    const currentStatus =
      course.status || (course.launch ? 'launch' : 'unlaunch');
    if (currentStatus === 'unlaunch') {
      return this.updateProgramStatus(courseId, 'launch');
    } else if (currentStatus === 'launch') {
      return this.updateProgramStatus(courseId, 'unlaunch');
    } else {
      throw new BadRequestException(
        `Program dengan status "${currentStatus}" tidak dapat di-toggle launch langsung.`,
      );
    }
  }

  async checkLearningStructureLock(courseId: string): Promise<{
    isLocked: boolean;
    reason?: string;
    hint?: string;
    hasWeeks: boolean;
    hasPortfolioGuide: boolean;
    hasFinalAssignment: boolean;
    hasSyllabus: boolean;
  }> {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      select: ['id', 'programType'],
    });

    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const [
      weeksCount,
      portfolioGuideCount,
      finalAssignmentCount,
      syllabusCount,
    ] = await Promise.all([
      this.weeksRepository.count({ where: { course: { id: courseId } } }),
      this.portfolioGuideRepository.count({
        where: { course: { id: courseId } },
      }),
      this.finalAssignmentRepository.count({ where: { courseId } }),
      this.syllabusRepository.count({ where: { course: { id: courseId } } }),
    ]);

    const hasWeeks = weeksCount > 0;
    const hasPortfolioGuide = portfolioGuideCount > 0;
    const hasFinalAssignment = finalAssignmentCount > 0;
    const hasSyllabus = syllabusCount > 0;

    const programType = course.programType || 'bootcamp';

    if (programType === 'non_bootcamp') {
      const isLocked = hasSyllabus || hasPortfolioGuide;
      const components: string[] = [];
      const componentsEn: string[] = [];
      if (hasSyllabus) {
        components.push('silabus');
        componentsEn.push('syllabus');
      }
      if (hasPortfolioGuide) {
        components.push('portfolio guide');
        componentsEn.push('portfolio guide');
      }

      return {
        isLocked,
        hasWeeks,
        hasPortfolioGuide,
        hasFinalAssignment,
        hasSyllabus,
        reason: isLocked
          ? `Learning structure tidak dapat diubah karena program sudah memiliki ${components.join(' dan ')}.`
          : undefined,
        hint: isLocked
          ? `Learning structure cannot be edited because this program already has ${componentsEn.join(' and ')}.`
          : undefined,
      };
    } else {
      const isLocked = hasWeeks || hasPortfolioGuide || hasFinalAssignment;
      const components: string[] = [];
      const componentsEn: string[] = [];
      if (hasWeeks) {
        components.push('week');
        componentsEn.push('week');
      }
      if (hasPortfolioGuide) {
        components.push('portfolio guide');
        componentsEn.push('portfolio guide');
      }
      if (hasFinalAssignment) {
        components.push('final assignment');
        componentsEn.push('final assignment');
      }

      return {
        isLocked,
        hasWeeks,
        hasPortfolioGuide,
        hasFinalAssignment,
        hasSyllabus,
        reason: isLocked
          ? `Learning structure tidak dapat diubah karena program sudah memiliki ${components.join(', ')}.`
          : undefined,
        hint: isLocked
          ? `Learning structure cannot be edited because this program already has ${componentsEn.join(', ')}.`
          : undefined,
      };
    }
  }

  async update(id: string, updateCourseDto: UpdateCoursesDto) {
    const course = await this.findOne(id);
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const currentProgramType = course.programType || 'bootcamp';
    if (
      updateCourseDto.programType !== undefined &&
      updateCourseDto.programType !== currentProgramType
    ) {
      const lockInfo = await this.checkLearningStructureLock(id);
      if (lockInfo.isLocked) {
        throw new BadRequestException(
          lockInfo.reason || 'Learning structure tidak dapat diubah.',
        );
      }
    }
    if (
      updateCourseDto.quota !== undefined &&
      updateCourseDto.quota !== null &&
      updateCourseDto.quota <= 0
    ) {
      throw new BadRequestException('Program quota must be greater than 0');
    }
    if (updateCourseDto.group && !isValidHttpUrl(updateCourseDto.group)) {
      throw new BadRequestException(
        'Group link must be a valid URL (http/https)',
      );
    }
    if (updateCourseDto.locationLink) {
      if (!isMapsLocationUrl(updateCourseDto.locationLink)) {
        throw new BadRequestException(
          'Link location must be a valid Maps URL (Google Maps, OpenStreetMap, Waze, Apple Maps)',
        );
      }
    }

    if (updateCourseDto.categoryId) {
      const category = await this.categoryRepository.findOne({
        where: { id: updateCourseDto.categoryId },
      });
      if (!category) {
        throw new NotFoundException('Category not found');
      }
      course.category = category;
    }

    if (updateCourseDto.courseTypeId) {
      const courseType = await this.courseTypeRepository.findOne({
        where: { id: updateCourseDto.courseTypeId },
      });
      if (!courseType) {
        throw new NotFoundException('Program type not found');
      }
      course.courseType = courseType;
    }

    if (updateCourseDto.technologiesIds !== undefined) {
      if (updateCourseDto.technologiesIds.length > 0) {
        course.technologies = await this.technologiesRepository.findBy({
          id: In(updateCourseDto.technologiesIds),
        });
      } else {
        course.technologies = [];
      }
    }

    const { endDate, ...otherProperties } = updateCourseDto;
    const persistable: Record<string, unknown> = { ...otherProperties };
    delete persistable.courseTypeId;
    delete persistable.categoryId;
    delete persistable.technologiesIds;
    delete persistable.mentoringsId;
    delete persistable.mentoringsIds;
    if ('time_start' in persistable) {
      persistable.time_start =
        typeof persistable.time_start === 'string' &&
        persistable.time_start.trim() !== ''
          ? persistable.time_start.trim()
          : null;
    }
    if ('time_end' in persistable) {
      persistable.time_end =
        typeof persistable.time_end === 'string' &&
        persistable.time_end.trim() !== ''
          ? persistable.time_end.trim()
          : null;
    }
    Object.assign(course, persistable);
    if (updateCourseDto.startDate) {
      course.startDate = new Date(updateCourseDto.startDate);
    }
    if (endDate) {
      course.startEnd = new Date(endDate);
    }
    if (updateCourseDto.start_registration) {
      course.start_registration = new Date(updateCourseDto.start_registration);
    }
    if (updateCourseDto.date_registration) {
      course.date_registration = new Date(updateCourseDto.date_registration);
    }

    return await this.courseRepository.save(course);
  }

  async remove(id: string, force: boolean = false) {
    const course = await this.findOne(id);
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const participantCount = course.userCourses?.length || 0;
    if (participantCount > 0 && !force) {
      throw new BadRequestException(
        `Program "${course.name}" cannot be deleted because it already has ${participantCount} enrolled participant(s). Please remove the participants first.`,
      );
    }

    return await this.courseRepository.remove(course);
  }

  async removeMany(ids: string[]) {
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      throw new BadRequestException(
        'Please select at least one program to delete.',
      );
    }

    const courses = await this.courseRepository.find({
      where: { id: In(ids) },
      relations: ['userCourses'],
    });
    if (!courses || courses.length === 0) {
      throw new NotFoundException('Selected programs were not found.');
    }

    const withParticipants = courses.filter(
      (c) => (c.userCourses || []).length > 0,
    );
    if (withParticipants.length > 0) {
      if (withParticipants.length === 1) {
        throw new BadRequestException(
          `Program "${withParticipants[0].name}" cannot be deleted because it already has ${withParticipants[0].userCourses.length} enrolled participant(s).`,
        );
      } else {
        const names = withParticipants.map((c) => `"${c.name}"`).join(', ');
        throw new BadRequestException(
          `Programs ${names} cannot be deleted because they already have enrolled participants.`,
        );
      }
    }

    for (const course of courses) {
      if (course.image) {
        await this.deleteFile(course.image);
      }
    }

    await this.courseRepository.remove(courses);
    return { success: true, count: courses.length };
  }

  async removeAll() {
    const courses = await this.courseRepository.find({
      relations: ['userCourses'],
    });
    if (!courses || courses.length === 0) {
      return { success: true, count: 0 };
    }

    const withParticipants = courses.filter(
      (c) => (c.userCourses || []).length > 0,
    );
    if (withParticipants.length > 0) {
      const names = withParticipants.map((c) => `"${c.name}"`).join(', ');
      throw new BadRequestException(
        `Cannot delete all programs because the following program(s) still have enrolled participants: ${names}.`,
      );
    }

    for (const course of courses) {
      if (course.image) {
        await this.deleteFile(course.image);
      }
    }

    await this.courseRepository.remove(courses);
    return { success: true, count: courses.length };
  }

  async deleteFile(url: string) {
    if (!url) return;

    try {
      const filePath = path.join(process.cwd(), 'public', url);
      await fs.unlink(filePath);
    } catch {
      // ignore
    }
  }
}
