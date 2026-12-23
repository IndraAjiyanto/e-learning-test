import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';
import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { Category } from 'src/entities/category.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { Session } from 'src/entities/session.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Score } from 'src/entities/score.entity';
import { Attendance } from 'src/entities/attendance.entity';
import { Assignment } from 'src/entities/assignment.entity';
import { AnswerTask } from 'src/entities/answer_task.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Payment } from 'src/entities/payment.entity';
import { Registration } from 'src/entities/registration.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { Certificates } from 'src/entities/certificate.entity';
import { UsersService } from 'src/users/users.service';
import { PortfoliosService } from 'src/portfolios/portfolios.service';
import { FinalAssignmentService } from 'src/final_assignment/final_assignment.service';
import {
  capabilitiesForCourse,
  certificateTemplateForCourse,
} from '../program-type';
import { parseIdList } from '../mappers/create-course.mapper';

@Injectable()
export class CourseLearningService {
  constructor(
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    @InjectRepository(CourseType)
    private readonly courseTypeRepository: Repository<CourseType>,
    @InjectRepository(Weeks)
    private readonly weeksRepository: Repository<Weeks>,
    @InjectRepository(WeekProgress)
    private readonly weekProgressRepository: Repository<WeekProgress>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    @InjectRepository(SessionProgress)
    private readonly sessionProgressRepository: Repository<SessionProgress>,
    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(Registration)
    private readonly registrationRepository: Repository<Registration>,
    @InjectRepository(Portofolios)
    private readonly portfolioRepository: Repository<Portofolios>,
    private readonly usersService: UsersService,
    private readonly portfoliosService: PortfoliosService,
    private readonly finalAssignmentService: FinalAssignmentService,
  ) {}

  private resolveActiveCourse(
    courses: Course[],
    courseId?: string,
  ): Course | undefined {
    const selectedCourseId = courseId ? String(courseId) : courses[0]?.id;
    return courses.find((c) => c.id === selectedCourseId) ?? courses[0];
  }

  removeMultipleCourseUsersByRawIds(rawIds: unknown, courseId: string) {
    return this.removeMultipleCourseUsers(parseIdList(rawIds), courseId);
  }

  async addUserToCourse(userId: string, courseId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('User Not Found');
    }

    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['weeks', 'weeks.session'],
    });
    if (!course) {
      throw new NotFoundException('Program Not Found');
    }

    const alreadyJoined = await this.userCourseRepository.findOne({
      where: { user: { id: userId }, course: { id: courseId } },
    });
    if (alreadyJoined) {
      throw new BadRequestException('User already joined the program');
    }

    const [pendingCount, enrolledCount] = await Promise.all([
      course.checkPaid === true
        ? this.paymentRepository.count({
            where: { course: { id: courseId }, process: 'process' },
          })
        : this.registrationRepository.count({
            where: { course: { id: courseId }, process: 'process' },
          }),
      this.userCourseRepository.count({
        where: { course: { id: courseId } },
      }),
    ]);
    const totalUsers = pendingCount + enrolledCount;

    if (
      course.quota !== null &&
      course.quota !== undefined &&
      course.quota > 0 &&
      totalUsers >= course.quota
    ) {
      throw new BadRequestException('The program is currently full');
    }

    const userCourses = this.userCourseRepository.create({
      progress: false,
      user,
      course,
    });
    await this.userCourseRepository.save(userCourses);

    if (course.weeks.length > 0) {
      await this.initializeInitialProgress(courseId, user, userCourses);
    }
  }

  private async initializeInitialProgress(
    courseId: string,
    user: User,
    userCourses: UserCourse,
  ) {
    const weeks = await this.weeksRepository.findOne({
      where: { course: { id: courseId }, weekNumber: 1 },
      relations: ['session'],
    });
    const lastWeek = await this.weeksRepository.findOne({
      where: { course: { id: courseId }, isFinal: true },
    });

    if (weeks) {
      const existingWeekProgress = await this.weekProgressRepository.findOne({
        where: { week: { id: weeks.id }, user: { id: user.id } },
      });
      await this.weekProgressRepository.save({
        ...(existingWeekProgress ? { id: existingWeekProgress.id } : {}),
        week: weeks,
        user,
        process: true,
        quiz: false,
      });

      const session = await this.sessionRepository.findOne({
        where: { weeks: { id: weeks.id }, sessionOrder: 1 },
        relations: [],
      });
      if (session) {
        const existingSessionProgress =
          await this.sessionProgressRepository.findOne({
            where: {
              session: { id: session.id },
              user: { id: user.id },
            },
          });
        await this.sessionProgressRepository.save({
          ...(existingSessionProgress
            ? { id: existingSessionProgress.id }
            : {}),
          session,
          user,
          isAttended: true,
          logbook: false,
        });
      }
    } else if (lastWeek) {
      const lastWeekProgress = await this.weekProgressRepository.findOne({
        where: {
          week: { id: lastWeek.id },
          user: { id: user.id },
          process: true,
          quiz: true,
        },
      });
      if (lastWeekProgress) {
        await this.userCourseRepository.update(userCourses.id, {
          progress: true,
        });
      }
    }
  }

  async removeMultipleCourseUsers(userIds: string[], courseId: string) {
    if (!userIds || userIds.length === 0) {
      return 0;
    }
    const userCourses = await this.userCourseRepository.find({
      where: {
        user: { id: In(userIds) },
        course: { id: courseId },
      },
    });
    if (userCourses.length > 0) {
      await this.userCourseRepository.remove(userCourses);
    }
    return userCourses.length;
  }

  async removeCourseUser(userId: string, courseId: string) {
    const userCourses = await this.userCourseRepository.findOne({
      where: { user: { id: userId }, course: { id: courseId } },
    });
    if (!userCourses) {
      throw new NotFoundException('User not found');
    }

    return await this.userCourseRepository.remove(userCourses);
  }

  async sumStudent(courseId: string) {
    const course = await this.courseRepository.findOne({
      select: ['id', 'checkPaid'],
      where: { id: courseId },
    });
    if (!course) return 0;

    const [pendingCount, enrolledCount] = await Promise.all([
      course.checkPaid === true
        ? this.paymentRepository.count({
            where: { course: { id: courseId }, process: 'process' },
          })
        : this.registrationRepository.count({
            where: { course: { id: courseId }, process: 'process' },
          }),
      this.userCourseRepository.count({
        where: { course: { id: courseId } },
      }),
    ]);
    return pendingCount + enrolledCount;
  }

  async findUserActivePayment(
    userId: string,
    courseId: string,
  ): Promise<Payment | null> {
    return this.paymentRepository.findOne({
      where: {
        user: { id: userId },
        course: { id: courseId },
        process: In(['process', 'approved']),
      },
      order: { createdAt: 'DESC' },
      relations: ['installment', 'invoice'],
    });
  }

  async checkUserInCourse(courseId: string, userId: string) {
    return await this.userCourseRepository.findOne({
      where: { course: { id: courseId }, user: { id: userId } },
    });
  }

  async getUserCourseRelation(userId: string, courseId: string) {
    return await this.userCourseRepository.findOne({
      where: { course: { id: courseId }, user: { id: userId } },
    });
  }

  async findOnePortfolio(userId: string, courseId: string) {
    return await this.portfolioRepository.findOne({
      where: { user: { id: userId }, course: { id: courseId } },
    });
  }

  async findMyCourse(userId: string) {
    const user = await this.userRepository.findOneBy({ id: userId });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    return await this.courseRepository
      .createQueryBuilder('course')
      .innerJoin(
        'course.userCourses',
        'userCourses',
        'userCourses.userId = :userId',
        { userId },
      )
      .leftJoinAndSelect('course.category', 'category')
      .leftJoinAndSelect('course.courseType', 'courseType')
      .leftJoinAndSelect('course.weeks', 'weeks')
      .leftJoinAndSelect(
        'weeks.weekProgresses',
        'weekProgresses',
        'weekProgresses.userId = :userId',
        { userId },
      )
      .leftJoinAndSelect('weeks.quiz', 'quiz')
      .leftJoinAndSelect('quiz.questions', 'questions')
      .orderBy('weeks.week_number', 'ASC')
      .getMany();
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

  async findCategoryMyProgram(userId: string) {
    return await this.categoryRepository.find({
      where: { courses: { userCourses: { user: { id: userId } } } },
    });
  }

  async findMyProgramCourseTypes(userId: string) {
    return await this.courseTypeRepository.find({
      where: { classes: { userCourses: { user: { id: userId } } } },
    });
  }

  async findWeeks(courseId: string, userId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    return await this.weeksRepository
      .createQueryBuilder('weeks')
      .leftJoinAndSelect(
        'weeks.weekProgresses',
        'weekProgresses',
        'weekProgresses.userId = :userId',
        { userId },
      )
      .leftJoinAndSelect('weeks.course', 'course')
      .leftJoinAndSelect(
        'course.userCourses',
        'userCourses',
        'userCourses.userId = :userId',
        { userId },
      )
      .leftJoinAndSelect(
        'course.portofolios',
        'portfolio',
        'portfolio.userId = :userId',
        { userId },
      )
      .where('weeks.courseId = :courseId', { courseId })
      .orderBy('weeks.week_number', 'ASC')
      .getMany();
  }

  async findLastWeek(courseId: string) {
    const weeks = await this.weeksRepository.find({
      where: { course: { id: courseId }, isFinal: true },
    });
    return weeks.length > 0;
  }

  async findQuiz(weeksId: string, userId: string) {
    return await this.quizRepository
      .createQueryBuilder('quiz')
      .leftJoinAndSelect(
        'quiz.quizProgresses',
        'quizProgresses',
        'quizProgresses.userId = :userId',
        { userId },
      )
      .leftJoinAndSelect('quiz.questions', 'questions')
      .leftJoinAndSelect('quiz.scores', 'scores', 'scores.userId = :userId', {
        userId,
      })
      .where('quiz.weeksId = :weeksId', { weeksId })
      .orderBy('quiz.createdAt', 'ASC')
      .getMany();
  }

  async findSession(weeksId: string, userId: string) {
    return await this.sessionRepository
      .createQueryBuilder('session')
      .leftJoinAndSelect('session.materials', 'materials')
      .leftJoinAndSelect(
        'session.sessionProgress',
        'sessionProgress',
        'sessionProgress.userId = :userId',
        { userId },
      )
      .leftJoinAndSelect(
        'session.logbooks',
        'logbooks',
        'logbooks.userId = :userId',
      )
      .leftJoinAndSelect(
        'session.attendances',
        'attendances',
        'attendances.userId = :userId',
        { userId },
      )
      .leftJoinAndSelect('session.assignments', 'assignments')
      .leftJoinAndSelect(
        'assignments.taskAnswers',
        'taskAnswers',
        'taskAnswers.userId = :userId',
        { userId },
      )
      .where('session.weeksId = :weeksId', { weeksId })
      .orderBy('session.sessionOrder', 'ASC')
      .getMany();
  }

  async findSessionDetail(sessionId: string, userId: string) {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
      relations: ['weeks', 'weeks.course'],
    });
    if (!session?.weeks?.course) {
      throw new NotFoundException('Session not found');
    }
    const courseId = session.weeks.course.id;

    const enrolment = await this.userCourseRepository.findOne({
      where: { user: { id: userId }, course: { id: courseId } },
    });
    if (!enrolment) {
      throw new NotFoundException('Session not found');
    }

    const siblings = await this.findSession(session.weeks.id, userId);
    const index = siblings.findIndex((x) => x.id === sessionId);
    const current = index >= 0 ? siblings[index] : null;
    if (!current) {
      throw new NotFoundException('Session not found');
    }

    const previous = index > 0 ? siblings[index - 1] : null;
    const prevLogbookDone = previous
      ? previous.sessionProgress?.[0]?.logbook === true ||
        previous.logbooks?.[0]?.process === 'approved'
      : false;
    const unlocked =
      index === 0 ||
      current.sessionProgress?.[0]?.isAttended === true ||
      prevLogbookDone;

    if (unlocked && current.sessionProgress?.[0]?.isAttended !== true) {
      const existing = await this.sessionProgressRepository.findOne({
        where: { user: { id: userId }, session: { id: current.id } },
      });
      if (existing) {
        await this.sessionProgressRepository.update(existing.id, {
          isAttended: true,
        });
      } else {
        await this.sessionProgressRepository.save({
          user: { id: userId },
          session: { id: current.id },
          isAttended: true,
          logbook: false,
        });
      }
    }

    const attended = (current.attendances?.length ?? 0) > 0;
    const logbookDone =
      current.sessionProgress?.[0]?.logbook === true ||
      current.logbooks?.[0]?.process === 'approved';

    return {
      session: current,
      week: session.weeks,
      course: session.weeks.course,
      previous,
      next:
        index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null,
      position: index + 1,
      totalSessions: siblings.length,
      unlocked,
      attended,
      logbookDone,
    };
  }

  async findLearningStats(courseId: string, userId: string) {
    const em = this.sessionRepository.manager;

    const forCourse = <T extends ObjectLiteral>(
      qb: SelectQueryBuilder<T>,
      alias: string,
    ) => qb.where(`${alias}.courseId = :courseId`, { courseId });

    const countDistinct = async <T extends ObjectLiteral>(
      qb: SelectQueryBuilder<T>,
      expr: string,
    ) => {
      const row = await qb
        .select(`COUNT(DISTINCT ${expr})`, 'c')
        .getRawOne<{ c?: string | number }>();
      return Number(row?.c ?? 0);
    };

    const [
      sessionsTotal,
      sessionsAttended,
      assignmentsTotal,
      assignmentsSubmitted,
      assignmentsApproved,
      quizzesTotal,
      quizzesPassed,
      logbooksTotal,
      logbooksApproved,
      logbooksRejected,
    ]: number[] = await Promise.all([
      forCourse(
        em.createQueryBuilder(Session, 's').innerJoin('s.weeks', 'w'),
        'w',
      ).getCount(),
      countDistinct(
        forCourse(
          em
            .createQueryBuilder(Attendance, 'a')
            .innerJoin('a.session', 's')
            .innerJoin('s.weeks', 'w'),
          'w',
        ).andWhere('a.userId = :userId', { userId }),
        's.id',
      ),
      forCourse(
        em
          .createQueryBuilder(Assignment, 'asg')
          .innerJoin('asg.session', 's')
          .innerJoin('s.weeks', 'w'),
        'w',
      ).getCount(),
      countDistinct(
        forCourse(
          em
            .createQueryBuilder(AnswerTask, 'at')
            .innerJoin('at.task', 'asg')
            .innerJoin('asg.session', 's')
            .innerJoin('s.weeks', 'w'),
          'w',
        ).andWhere('at.userId = :userId', { userId }),
        'asg.id',
      ),
      countDistinct(
        forCourse(
          em
            .createQueryBuilder(AnswerTask, 'at')
            .innerJoin('at.task', 'asg')
            .innerJoin('asg.session', 's')
            .innerJoin('s.weeks', 'w'),
          'w',
        )
          .andWhere('at.userId = :userId', { userId })
          .andWhere("at.process = 'approved'"),
        'asg.id',
      ),
      forCourse(
        em.createQueryBuilder(Quiz, 'q').innerJoin('q.weeks', 'w'),
        'w',
      ).getCount(),
      countDistinct(
        forCourse(
          em
            .createQueryBuilder(Score, 'sc')
            .innerJoin('sc.quiz', 'q')
            .innerJoin('q.weeks', 'w'),
          'w',
        )
          .andWhere('sc.userId = :userId', { userId })
          .andWhere('sc.score >= q.minimum_score'),
        'q.id',
      ),
      forCourse(
        em
          .createQueryBuilder(Logbook, 'l')
          .innerJoin('l.session', 's')
          .innerJoin('s.weeks', 'w'),
        'w',
      )
        .andWhere('l.userId = :userId', { userId })
        .getCount(),
      forCourse(
        em
          .createQueryBuilder(Logbook, 'l')
          .innerJoin('l.session', 's')
          .innerJoin('s.weeks', 'w'),
        'w',
      )
        .andWhere('l.userId = :userId', { userId })
        .andWhere("l.process = 'approved'")
        .getCount(),
      forCourse(
        em
          .createQueryBuilder(Logbook, 'l')
          .innerJoin('l.session', 's')
          .innerJoin('s.weeks', 'w'),
        'w',
      )
        .andWhere('l.userId = :userId', { userId })
        .andWhere("l.process = 'rejected'")
        .getCount(),
    ]);

    const pct = (done: number, total: number) =>
      total > 0 ? Math.round((done / total) * 100) : 0;

    return {
      sessions: {
        total: sessionsTotal,
        attended: sessionsAttended,
        percent: pct(sessionsAttended, sessionsTotal),
      },
      assignments: {
        total: assignmentsTotal,
        submitted: assignmentsSubmitted,
        approved: assignmentsApproved,
        pending: Math.max(0, assignmentsTotal - assignmentsSubmitted),
        percent: pct(assignmentsApproved, assignmentsTotal),
      },
      quizzes: {
        total: quizzesTotal,
        passed: quizzesPassed,
        percent: pct(quizzesPassed, quizzesTotal),
      },
      logbooks: {
        total: logbooksTotal,
        approved: logbooksApproved,
        rejected: logbooksRejected,
        inReview: Math.max(
          0,
          logbooksTotal - logbooksApproved - logbooksRejected,
        ),
        percent: pct(logbooksApproved, logbooksTotal),
      },
    };
  }

  async findWeekSummaries(courseId?: string, userId?: string) {
    const summaries: Record<
      string,
      {
        sessions: number;
        attended: number;
        assignments: number;
        submitted: number;
        quizzes: number;
        quizzesUnlocked: number;
        quizzesPassed: number;
      }
    > = {};
    if (!courseId || !userId) return summaries;

    const em = this.sessionRepository.manager;
    const forCourse = <T extends ObjectLiteral>(qb: SelectQueryBuilder<T>) =>
      qb.where('w.courseId = :courseId', { courseId });

    const perWeek = async <T extends ObjectLiteral>(
      qb: SelectQueryBuilder<T>,
      expr: string,
    ) =>
      (await qb
        .select('w.id', 'weekId')
        .addSelect(`COUNT(DISTINCT ${expr})`, 'c')
        .groupBy('w.id')
        .getRawMany<{ weekId: string; c: string }>()) as Array<{
        weekId: string;
        c: string;
      }>;

    const [
      sessions,
      attended,
      assignments,
      submitted,
      quizzes,
      quizzesUnlocked,
      quizzesPassed,
    ] = await Promise.all([
      perWeek(
        forCourse(
          em.createQueryBuilder(Session, 's').innerJoin('s.weeks', 'w'),
        ),
        's.id',
      ),
      perWeek(
        forCourse(
          em
            .createQueryBuilder(Attendance, 'a')
            .innerJoin('a.session', 's')
            .innerJoin('s.weeks', 'w'),
        ).andWhere('a.userId = :userId', { userId }),
        's.id',
      ),
      perWeek(
        forCourse(
          em
            .createQueryBuilder(Assignment, 'asg')
            .innerJoin('asg.session', 's')
            .innerJoin('s.weeks', 'w'),
        ),
        'asg.id',
      ),
      perWeek(
        forCourse(
          em
            .createQueryBuilder(AnswerTask, 'at')
            .innerJoin('at.task', 'asg')
            .innerJoin('asg.session', 's')
            .innerJoin('s.weeks', 'w'),
        ).andWhere('at.userId = :userId', { userId }),
        'asg.id',
      ),
      perWeek(
        forCourse(em.createQueryBuilder(Quiz, 'q').innerJoin('q.weeks', 'w')),
        'q.id',
      ),
      perWeek(
        forCourse(
          em
            .createQueryBuilder(QuizProgress, 'qp')
            .innerJoin('qp.quiz', 'q')
            .innerJoin('q.weeks', 'w'),
        )
          .andWhere('qp.userId = :userId', { userId })
          .andWhere('qp.process = true'),
        'q.id',
      ),
      perWeek(
        forCourse(
          em
            .createQueryBuilder(Score, 'sc')
            .innerJoin('sc.quiz', 'q')
            .innerJoin('q.weeks', 'w'),
        )
          .andWhere('sc.userId = :userId', { userId })
          .andWhere('sc.score >= q.minimum_score'),
        'q.id',
      ),
    ]);

    const blank = () => ({
      sessions: 0,
      attended: 0,
      assignments: 0,
      submitted: 0,
      quizzes: 0,
      quizzesUnlocked: 0,
      quizzesPassed: 0,
    });
    const merge = (
      list: Array<{ weekId: string; c: string }>,
      key: keyof ReturnType<typeof blank>,
    ) => {
      for (const row of list) {
        summaries[row.weekId] ??= blank();
        summaries[row.weekId][key] = Number(row.c ?? 0);
      }
    };

    merge(sessions, 'sessions');
    merge(attended, 'attended');
    merge(assignments, 'assignments');
    merge(submitted, 'submitted');
    merge(quizzes, 'quizzes');
    merge(quizzesUnlocked, 'quizzesUnlocked');
    merge(quizzesPassed, 'quizzesPassed');

    return summaries;
  }

  async findSyllabusForUser(courseId: string, userId: string) {
    const syllabuses = await this.courseRepository.manager
      .getRepository(Syllabus)
      .find({
        where: { course: { id: courseId } },
        order: { syllabusNumber: 'ASC', createdAt: 'ASC' },
        relations: ['quiz'],
      });

    const quizIds = syllabuses
      .flatMap((s) => s.quiz || [])
      .map((q) => q.id)
      .filter(Boolean);

    let userScores: Score[] = [];
    if (quizIds.length > 0) {
      userScores = await this.courseRepository.manager
        .getRepository(Score)
        .createQueryBuilder('score')
        .innerJoinAndSelect('score.quiz', 'quiz')
        .innerJoin('score.user', 'user')
        .where('quiz.id IN (:...quizIds)', { quizIds })
        .andWhere('user.id = :userId', { userId })
        .getMany();
    }

    let previousPassed = true;
    return syllabuses.map((s, idx) => {
      const quiz = s.quiz?.[0] || null;
      const minScore = quiz?.minScore ?? 80;
      const matchingScores = quiz
        ? userScores.filter((sc) => sc.quiz?.id === quiz.id)
        : [];
      const hasAttempt = matchingScores.length > 0;
      const bestScore = hasAttempt
        ? Math.max(...matchingScores.map((sc) => Number(sc.score)))
        : null;

      const isUnlocked = idx === 0 ? true : previousPassed;
      const isPassed =
        isUnlocked && quiz
          ? bestScore !== null && bestScore >= minScore
          : false;

      const prevSyllabus = idx > 0 ? syllabuses[idx - 1] : null;
      const prevQuiz = prevSyllabus?.quiz?.[0] || null;
      const prevMinScore = prevQuiz?.minScore ?? 80;
      const prevHasQuiz = !!prevQuiz;

      previousPassed = isUnlocked && isPassed;

      return {
        id: s.id,
        title: s.title,
        syllabusNumber: s.syllabusNumber,
        description: s.description,
        quizId: quiz?.id || null,
        minScore,
        bestScore,
        hasAttempt,
        isUnlocked,
        isPassed,
        isCompleted: isPassed,
        prevMinScore,
        prevHasQuiz,
      };
    });
  }

  async getMyProgramShellData(
    targetUserId: string,
    currentUserId: string,
    query: { courseId?: string; tab?: string },
  ) {
    const [
      course,
      category,
      courseType,
      profileUser,
      logbooks,
      portfolio,
      certificateCourseIds,
      dashboardData,
      enrolments,
    ] = await Promise.all([
      this.findMyCourse(targetUserId),
      this.findCategoryMyProgram(targetUserId),
      this.findMyProgramCourseTypes(targetUserId),
      this.usersService.findOne(targetUserId),
      this.usersService.findAllLogbooks(targetUserId),
      this.usersService.findPortfolio(targetUserId),
      this.usersService.findCertificateCourseIds(targetUserId),
      this.usersService.getDashboardData(currentUserId),
      this.usersService.findWithCourses(targetUserId),
    ]);

    const userWithCourses = { userCourses: course.map((c) => ({ course: c })) };
    const activeCourse = this.resolveActiveCourse(course, query.courseId);
    const portfolioCourseIds = portfolio
      .map((item) => item.course?.id)
      .filter((cid): cid is string => Boolean(cid));

    const { dashboardStats, ongoingCourses, programComposition } =
      dashboardData;
    const caps = capabilitiesForCourse(activeCourse);

    let initialSection =
      String(query.tab || '') || (query.courseId ? 'uiux' : 'learning');
    if (
      initialSection === 'assignment' &&
      !caps.finalAssignment &&
      caps.structure !== 'weeks'
    ) {
      initialSection = 'uiux';
    }

    const stats = activeCourse
      ? await this.findLearningStats(activeCourse.id, targetUserId)
      : null;
    const activeCourseCompleted = !!enrolments?.userCourses?.find(
      (uc) => uc.course?.id === activeCourse?.id && uc.progress,
    );

    const isNonBootcamp =
      activeCourse?.programType === 'non_bootcamp' ||
      (activeCourse?.programType as string) === 'non_bootcamp';
    const isProgramNotStarted = isNonBootcamp
      ? activeCourse?.status === 'unlaunch'
      : activeCourse?.status === 'launch' ||
        activeCourse?.status === 'unlaunch';

    return {
      course,
      activeCourse,
      category,
      courseType,
      userWithCourses,
      logbooks,
      portfolio,
      portfolioCourseIds,
      certificateCourseIds,
      hasBiodata: Boolean(profileUser.biodata?.fullName?.trim()),
      certificateTemplates: Object.fromEntries(
        course.map((item) => [item.id, certificateTemplateForCourse(item)]),
      ),
      activeSection: query.courseId ? 'uiux' : 'learning',
      initialSection,
      stats,
      activeCourseCompleted,
      caps,
      isProgramNotStarted,
      programCaps: Object.fromEntries(
        course.map((c) => [c.id, capabilitiesForCourse(c)]),
      ),
      dashboardStats,
      ongoingCourses,
      programComposition,
      bareShell: true,
    };
  }

  async getStartLearningFragmentView(userId: string, courseId?: string) {
    const course = await this.findMyCourse(userId);
    const activeCourse = this.resolveActiveCourse(course, courseId);

    if (!activeCourse) {
      return null;
    }

    const isNonBootcamp =
      activeCourse.programType === 'non_bootcamp' ||
      (activeCourse.programType as string) === 'non_bootcamp';
    const isProgramNotStarted = isNonBootcamp
      ? activeCourse.status === 'unlaunch'
      : activeCourse.status === 'launch' || activeCourse.status === 'unlaunch';
    const caps = capabilitiesForCourse(activeCourse);

    if (isNonBootcamp) {
      const syllabuses = await this.findSyllabusForUser(
        activeCourse.id,
        userId,
      );

      return {
        view: 'partials/user/sidebar_user_profile/my_learning/start_learning/non_bootcamp',
        data: {
          course: activeCourse,
          syllabuses,
          caps,
          isProgramNotStarted,
          isNonBootcamp: true,
        },
      };
    }

    const [minggu, user_kelas, portfolio] = await Promise.all([
      this.findWeeks(activeCourse.id, userId),
      this.getUserCourseRelation(userId, activeCourse.id),
      this.findOnePortfolio(userId, activeCourse.id),
    ]);

    const weekState = (w: (typeof minggu)[number]) => {
      const p = w.weekProgresses?.[0];
      return { unlocked: p?.process === true, done: p?.quiz === true };
    };
    const totalWeeks = minggu.length;
    const completedWeeks = minggu.filter((w) => weekState(w).done).length;
    const currentWeek =
      minggu.find((w) => {
        const st = weekState(w);
        return st.unlocked && !st.done;
      }) ?? null;
    const progress = {
      totalWeeks,
      completedWeeks,
      percent: totalWeeks ? Math.round((completedWeeks / totalWeeks) * 100) : 0,
      currentWeekId: currentWeek?.id ?? null,
      currentWeekNumber: currentWeek?.weekNumber ?? null,
      allDone: totalWeeks > 0 && completedWeeks === totalWeeks,
    };

    return {
      view: 'partials/user/sidebar_user_profile/my_learning/start_learning/index',
      data: {
        course: activeCourse,
        minggu,
        progress,
        user_kelas,
        portfolio,
        caps,
        isProgramNotStarted,
        isNonBootcamp: false,
      },
    };
  }

  async getPortfolioGuideFragmentData(userId: string, courseId?: string) {
    const course = await this.findMyCourse(userId);
    const activeCourse = this.resolveActiveCourse(course, courseId);

    const [guide, unlocked] = activeCourse?.id
      ? await Promise.all([
          this.portfoliosService.getPortfolioGuide(activeCourse.id),
          this.portfoliosService.hasCompletedLearning(userId, activeCourse.id),
        ])
      : [null, false];

    return {
      course: activeCourse,
      guide,
      unlocked,
      caps: capabilitiesForCourse(activeCourse),
    };
  }

  async getAssignmentFragmentData(userId: string, courseId?: string) {
    const course = await this.findMyCourse(userId);
    const activeCourse = this.resolveActiveCourse(course, courseId);
    const caps = capabilitiesForCourse(activeCourse);

    if (caps.finalAssignment) {
      const finalAssignment = activeCourse?.id
        ? await this.finalAssignmentService.findByCourse(activeCourse.id)
        : null;
      const [finalAssignmentSubmission, isLocked] = await Promise.all([
        finalAssignment?.id && userId
          ? this.finalAssignmentService.findSubmissionByUser(
              finalAssignment.id,
              userId,
            )
          : Promise.resolve(null),
        activeCourse?.id && userId
          ? this.finalAssignmentService.isLocked(activeCourse.id, userId)
          : Promise.resolve(false),
      ]);

      return {
        course: activeCourse,
        stats: null,
        weekSummaries: null,
        caps,
        finalAssignment,
        finalAssignmentSubmission,
        isLocked,
      };
    }

    if (caps.structure !== 'weeks') {
      return {
        course: activeCourse,
        stats: null,
        weekSummaries: null,
        caps,
        finalAssignment: null,
        finalAssignmentSubmission: null,
      };
    }

    const [stats, weekSummaries] = await Promise.all([
      activeCourse?.id
        ? this.findLearningStats(activeCourse.id, userId)
        : Promise.resolve(null),
      this.findWeekSummaries(activeCourse?.id, userId),
    ]);

    return {
      course: activeCourse,
      stats,
      weekSummaries,
      caps,
      finalAssignment: null,
      finalAssignmentSubmission: null,
    };
  }

  async getWeeklyTabFragmentData(userId: string, courseId?: string) {
    const course = await this.findMyCourse(userId);
    const activeCourse = this.resolveActiveCourse(course, courseId);

    const [stats, weekSummaries] = await Promise.all([
      activeCourse?.id
        ? this.findLearningStats(activeCourse.id, userId)
        : Promise.resolve(null),
      this.findWeekSummaries(activeCourse?.id, userId),
    ]);

    return {
      course: activeCourse,
      stats,
      weekSummaries,
      caps: capabilitiesForCourse(activeCourse),
    };
  }

  async getSessionDetailViewData(sessionId: string, userId: string) {
    const detail = await this.findSessionDetail(sessionId, userId);

    if (!detail.unlocked) {
      return {
        unlocked: false as const,
        redirectUrl: `/program/myProgram/${userId}?courseId=${detail.course.id}`,
      };
    }

    const byType = (t: string) =>
      detail.session.materials.filter((m) => m.fileType === t);
    const materialGroups = [
      { type: 'pdf', icon: 'fa-file-pdf', items: byType('pdf') },
      { type: 'ppt', icon: 'fa-file-powerpoint', items: byType('ppt') },
      { type: 'video', icon: 'fa-circle-play', items: byType('video') },
    ].filter((g) => g.items.length > 0);

    const assignments = detail.session.assignments.map((a) => {
      const answer = a.taskAnswers?.[0] ?? null;
      const status: 'not_submitted' | 'in_review' | 'approved' | 'rejected' =
        !answer
          ? 'not_submitted'
          : answer.process === 'approved'
            ? 'approved'
            : answer.process === 'rejected'
              ? 'rejected'
              : 'in_review';
      return { ...a, answer, status, submitted: !!answer };
    });
    const logbook = detail.session.logbooks?.[0] ?? null;

    const sessionCaps = capabilitiesForCourse(
      detail.session?.weeks?.course ?? null,
    );

    const steps = [
      { key: 'attendance', done: detail.attended, available: true },
      {
        key: 'materials',
        done: detail.session.materials.length > 0 && detail.attended,
        available: detail.session.materials.length > 0,
      },
      {
        key: 'assignment',
        done:
          assignments.length > 0 &&
          assignments.every((a) => a.status === 'approved'),
        available: assignments.length > 0,
      },
      {
        key: 'logbook',
        done: detail.logbookDone,
        available: sessionCaps.logbookEnabled,
      },
    ];
    const stepsAvailable = steps.filter((x) => x.available);
    const stepsDone = stepsAvailable.filter((x) => x.done).length;

    return {
      unlocked: true as const,
      data: {
        ...detail,
        caps: sessionCaps,
        materialGroups,
        materialsCount: detail.session.materials.length,
        materialsLocked: !detail.attended,
        assignments,
        logbook,
        steps,
        stepsDone,
        stepsTotal: stepsAvailable.length,
        stepsPercent: stepsAvailable.length
          ? Math.round((stepsDone / stepsAvailable.length) * 100)
          : 0,
        bareShell: true,
      },
    };
  }

  async getCourseUserProgress(courseId: string, userId: string) {
    const [course, student, enrollment] = await Promise.all([
      this.courseRepository.findOne({
        where: { id: courseId },
        relations: ['category', 'courseType'],
      }),
      this.userRepository.findOne({
        where: { id: userId },
        relations: ['biodata'],
      }),
      this.userCourseRepository.findOne({
        where: { course: { id: courseId }, user: { id: userId } },
      }),
    ]);

    if (!course) {
      throw new NotFoundException('Program not found');
    }
    if (!student) {
      throw new NotFoundException('User not found');
    }
    if (!enrollment) {
      throw new NotFoundException('User is not enrolled in this program');
    }

    const caps = capabilitiesForCourse(course);
    const em = this.courseRepository.manager;
    const pct = (done: number, total: number) =>
      total > 0 ? Math.round((done / total) * 100) : 0;

    const [portfolio, certificate, finalAssignment] = await Promise.all([
      this.portfolioRepository.findOne({
        where: { course: { id: courseId }, user: { id: userId } },
        order: { createdAt: 'DESC' },
      }),
      em.getRepository(Certificates).findOne({
        where: { course: { id: courseId }, user: { id: userId } },
        order: { createdAt: 'DESC' },
      }),
      caps.finalAssignment
        ? this.finalAssignmentService.findByCourse(courseId)
        : Promise.resolve(null),
    ]);

    const finalAssignmentSubmission =
      caps.finalAssignment && finalAssignment?.id
        ? await this.finalAssignmentService.findSubmissionByUser(
            finalAssignment.id,
            userId,
          )
        : null;

    if (caps.structure === 'syllabus') {
      const syllabuses = await em.getRepository(Syllabus).find({
        where: { course: { id: courseId } },
        order: { syllabusNumber: 'ASC', createdAt: 'ASC' },
        relations: ['quiz', 'materials'],
      });

      const quizIds = syllabuses
        .flatMap((s) => s.quiz || [])
        .map((q) => q.id)
        .filter(Boolean);

      const userScores =
        quizIds.length > 0
          ? await em
              .getRepository(Score)
              .createQueryBuilder('score')
              .innerJoinAndSelect('score.quiz', 'quiz')
              .innerJoin('score.user', 'user')
              .where('quiz.id IN (:...quizIds)', { quizIds })
              .andWhere('user.id = :userId', { userId })
              .orderBy('score.createdAt', 'DESC')
              .getMany()
          : [];

      const scoresByQuiz = new Map<string, Score[]>();
      for (const sc of userScores) {
        const qId = sc.quiz?.id;
        if (!qId) continue;
        const list = scoresByQuiz.get(qId) ?? [];
        list.push(sc);
        scoresByQuiz.set(qId, list);
      }

      let previousPassed = true;
      let quizzesTotal = 0;
      let quizzesPassed = 0;
      let syllabusCompleted = 0;
      let hasAnyActivity = false;

      const syllabusItems = syllabuses.map((s, idx) => {
        const quiz = s.quiz?.[0] ?? null;
        const minScore = quiz?.minScore ?? 80;
        const matchingScores = quiz ? (scoresByQuiz.get(quiz.id) ?? []) : [];
        const attemptsCount = matchingScores.length;
        const bestScore =
          attemptsCount > 0
            ? Math.max(...matchingScores.map((sc) => Number(sc.score)))
            : null;
        const latestScore =
          attemptsCount > 0 ? Number(matchingScores[0].score) : null;
        const latestScoreAt =
          attemptsCount > 0 ? matchingScores[0].createdAt : null;

        if (attemptsCount > 0) hasAnyActivity = true;

        const isUnlocked = idx === 0 ? true : previousPassed;
        const isPassed =
          isUnlocked && quiz
            ? bestScore !== null && bestScore >= minScore
            : false;

        if (quiz) {
          quizzesTotal += 1;
          if (isPassed) quizzesPassed += 1;
        }
        if (isPassed) syllabusCompleted += 1;

        previousPassed = isUnlocked && isPassed;

        const status: 'completed' | 'in_progress' | 'locked' = isPassed
          ? 'completed'
          : isUnlocked
            ? 'in_progress'
            : 'locked';

        return {
          id: s.id,
          syllabusNumber: s.syllabusNumber,
          title: s.title,
          description: s.description,
          isFinal: s.isFinal,
          materialsCount: s.materials?.length ?? 0,
          isUnlocked,
          isPassed,
          isCompleted: isPassed,
          status,
          quiz: quiz
            ? {
                id: quiz.id,
                quizName: quiz.quizName,
                minScore,
                duration: quiz.duration,
                attemptsCount,
                bestScore,
                latestScore,
                latestScoreAt,
                passed: bestScore !== null && bestScore >= minScore,
              }
            : null,
        };
      });

      const currentItem = syllabusItems.find(
        (item) => item.status === 'in_progress',
      );
      const syllabusTotal = syllabusItems.length;
      const syllabusPercent = pct(syllabusCompleted, syllabusTotal);

      const overallStatus: 'completed' | 'in_progress' | 'not_started' =
        enrollment.progress
          ? 'completed'
          : syllabusCompleted > 0 || hasAnyActivity
            ? 'in_progress'
            : 'not_started';

      const currentLabel = enrollment.progress
        ? 'Completed'
        : currentItem
          ? `Syllabus ${currentItem.syllabusNumber}`
          : syllabusTotal > 0 && syllabusCompleted === syllabusTotal
            ? 'All Syllabus Completed'
            : 'Not Started';

      return {
        course,
        student,
        enrollment,
        caps,
        structure: 'syllabus' as const,
        summary: {
          overallPercent: syllabusPercent,
          overallStatus,
          currentLabel,
          syllabusTotal,
          syllabusCompleted,
          syllabusPercent,
          quizzesTotal,
          quizzesPassed,
          quizzesPercent: pct(quizzesPassed, quizzesTotal),
          weeksTotal: 0,
          weeksCompleted: 0,
          weeksPercent: 0,
          sessionsTotal: 0,
          sessionsAttended: 0,
          sessionsPercent: 0,
          assignmentsTotal: 0,
          assignmentsSubmitted: 0,
          assignmentsApproved: 0,
          assignmentsPercent: 0,
          logbooksTotal: 0,
          logbooksApproved: 0,
          logbooksInReview: 0,
          logbooksRejected: 0,
          logbooksPercent: 0,
        },
        weeks: [],
        syllabusItems,
        finalAssignment,
        finalAssignmentSubmission,
        portfolio,
        certificate,
      };
    }

    // Bootcamp & LPK (structure === 'weeks')
    const rawWeeks = await this.weeksRepository.find({
      where: { course: { id: courseId } },
      order: { weekNumber: 'ASC' },
    });

    const weekIds = rawWeeks.map((w) => w.id);

    const [weekProgresses, rawSessions, rawQuizzes] =
      weekIds.length > 0
        ? await Promise.all([
            this.weekProgressRepository
              .createQueryBuilder('wp')
              .innerJoinAndSelect('wp.week', 'w')
              .innerJoin('wp.user', 'u')
              .where('w.id IN (:...weekIds)', { weekIds })
              .andWhere('u.id = :userId', { userId })
              .getMany(),
            this.sessionRepository
              .createQueryBuilder('s')
              .innerJoinAndSelect('s.weeks', 'w')
              .where('w.id IN (:...weekIds)', { weekIds })
              .orderBy('s.sessionOrder', 'ASC')
              .addOrderBy('s.createdAt', 'ASC')
              .getMany(),
            this.quizRepository
              .createQueryBuilder('q')
              .innerJoinAndSelect('q.weeks', 'w')
              .where('w.id IN (:...weekIds)', { weekIds })
              .orderBy('q.createdAt', 'ASC')
              .getMany(),
          ])
        : [[], [], []];

    const sessionIds = rawSessions.map((s) => s.id);
    const quizIds = rawQuizzes.map((q) => q.id);

    const [
      sessionProgresses,
      attendances,
      logbooks,
      assignments,
      quizProgresses,
      scores,
    ] = await Promise.all([
      sessionIds.length > 0
        ? this.sessionProgressRepository
            .createQueryBuilder('sp')
            .innerJoinAndSelect('sp.session', 's')
            .innerJoin('sp.user', 'u')
            .where('s.id IN (:...sessionIds)', { sessionIds })
            .andWhere('u.id = :userId', { userId })
            .getMany()
        : Promise.resolve([]),
      sessionIds.length > 0
        ? em
            .getRepository(Attendance)
            .createQueryBuilder('a')
            .innerJoinAndSelect('a.session', 's')
            .innerJoin('a.user', 'u')
            .where('s.id IN (:...sessionIds)', { sessionIds })
            .andWhere('u.id = :userId', { userId })
            .orderBy('a.createdAt', 'DESC')
            .getMany()
        : Promise.resolve([]),
      sessionIds.length > 0
        ? em
            .getRepository(Logbook)
            .createQueryBuilder('l')
            .innerJoinAndSelect('l.session', 's')
            .innerJoin('l.user', 'u')
            .where('s.id IN (:...sessionIds)', { sessionIds })
            .andWhere('u.id = :userId', { userId })
            .orderBy('l.createdAt', 'DESC')
            .getMany()
        : Promise.resolve([]),
      sessionIds.length > 0
        ? em
            .getRepository(Assignment)
            .createQueryBuilder('asg')
            .innerJoinAndSelect('asg.session', 's')
            .where('s.id IN (:...sessionIds)', { sessionIds })
            .orderBy('asg.createdAt', 'ASC')
            .getMany()
        : Promise.resolve([]),
      quizIds.length > 0
        ? em
            .getRepository(QuizProgress)
            .createQueryBuilder('qp')
            .innerJoinAndSelect('qp.quiz', 'q')
            .innerJoin('qp.user', 'u')
            .where('q.id IN (:...quizIds)', { quizIds })
            .andWhere('u.id = :userId', { userId })
            .getMany()
        : Promise.resolve([]),
      quizIds.length > 0
        ? em
            .getRepository(Score)
            .createQueryBuilder('sc')
            .innerJoinAndSelect('sc.quiz', 'q')
            .innerJoin('sc.user', 'u')
            .where('q.id IN (:...quizIds)', { quizIds })
            .andWhere('u.id = :userId', { userId })
            .orderBy('sc.createdAt', 'DESC')
            .getMany()
        : Promise.resolve([]),
    ]);

    const assignmentIds = assignments.map((a) => a.id);
    const answerTasks =
      assignmentIds.length > 0
        ? await em
            .getRepository(AnswerTask)
            .createQueryBuilder('at')
            .innerJoinAndSelect('at.task', 'asg')
            .innerJoin('at.user', 'u')
            .where('asg.id IN (:...assignmentIds)', { assignmentIds })
            .andWhere('u.id = :userId', { userId })
            .orderBy('at.createdAt', 'DESC')
            .getMany()
        : [];

    // Index records by parent id
    const wpByWeek = new Map<string, WeekProgress>();
    for (const wp of weekProgresses) {
      if (wp.week?.id && !wpByWeek.has(wp.week.id)) {
        wpByWeek.set(wp.week.id, wp);
      }
    }

    const spBySession = new Map<string, SessionProgress>();
    for (const sp of sessionProgresses) {
      if (sp.session?.id && !spBySession.has(sp.session.id)) {
        spBySession.set(sp.session.id, sp);
      }
    }

    const attendanceBySession = new Map<string, Attendance>();
    for (const a of attendances) {
      if (a.session?.id && !attendanceBySession.has(a.session.id)) {
        attendanceBySession.set(a.session.id, a);
      }
    }

    const logbookBySession = new Map<string, Logbook>();
    for (const l of logbooks) {
      if (l.session?.id && !logbookBySession.has(l.session.id)) {
        logbookBySession.set(l.session.id, l);
      }
    }

    const answerByAssignment = new Map<string, AnswerTask>();
    for (const at of answerTasks) {
      if (at.task?.id && !answerByAssignment.has(at.task.id)) {
        answerByAssignment.set(at.task.id, at);
      }
    }

    const assignmentsBySession = new Map<string, Assignment[]>();
    for (const asg of assignments) {
      const sId = asg.session?.id;
      if (!sId) continue;
      const list = assignmentsBySession.get(sId) ?? [];
      list.push(asg);
      assignmentsBySession.set(sId, list);
    }

    const qpByQuiz = new Map<string, QuizProgress>();
    for (const qp of quizProgresses) {
      if (qp.quiz?.id && !qpByQuiz.has(qp.quiz.id)) {
        qpByQuiz.set(qp.quiz.id, qp);
      }
    }

    const scoresByQuiz = new Map<string, Score[]>();
    for (const sc of scores) {
      const qId = sc.quiz?.id;
      if (!qId) continue;
      const list = scoresByQuiz.get(qId) ?? [];
      list.push(sc);
      scoresByQuiz.set(qId, list);
    }

    const sessionsByWeek = new Map<string, Session[]>();
    for (const s of rawSessions) {
      const wId = s.weeks?.id;
      if (!wId) continue;
      const list = sessionsByWeek.get(wId) ?? [];
      list.push(s);
      sessionsByWeek.set(wId, list);
    }

    const quizzesByWeek = new Map<string, Quiz[]>();
    for (const q of rawQuizzes) {
      const wId = q.weeks?.id;
      if (!wId) continue;
      const list = quizzesByWeek.get(wId) ?? [];
      list.push(q);
      quizzesByWeek.set(wId, list);
    }

    let weeksCompleted = 0;
    let totalSessions = 0;
    let totalSessionsAttended = 0;
    let totalAssignments = 0;
    let totalAssignmentsSubmitted = 0;
    let totalAssignmentsApproved = 0;
    let totalQuizzes = 0;
    let totalQuizzesPassed = 0;
    let totalLogbooks = 0;
    let totalLogbooksApproved = 0;
    let totalLogbooksRejected = 0;

    const weeks = rawWeeks.map((w) => {
      const wp = wpByWeek.get(w.id) ?? null;
      const isUnlocked = wp?.process === true;
      const isCompleted = wp?.quiz === true;
      if (isCompleted) weeksCompleted += 1;

      const weekSessionsRaw = sessionsByWeek.get(w.id) ?? [];
      let wSessionsAttended = 0;
      let wAssignmentsTotal = 0;
      let wAssignmentsSubmitted = 0;
      let wAssignmentsApproved = 0;
      let wLogbooksTotal = 0;
      let wLogbooksApproved = 0;

      const sessions = weekSessionsRaw.map((s) => {
        const sp = spBySession.get(s.id) ?? null;
        const attendance = attendanceBySession.get(s.id) ?? null;
        const logbook = logbookBySession.get(s.id) ?? null;
        const hasAttendance = Boolean(attendance);
        const logbookDone =
          sp?.logbook === true || logbook?.process === 'approved';

        if (hasAttendance) wSessionsAttended += 1;
        if (logbook) {
          wLogbooksTotal += 1;
          totalLogbooks += 1;
          if (logbook.process === 'approved') {
            wLogbooksApproved += 1;
            totalLogbooksApproved += 1;
          } else if (logbook.process === 'rejected') {
            totalLogbooksRejected += 1;
          }
        }

        const sessionAssignments = (assignmentsBySession.get(s.id) ?? []).map(
          (asg) => {
            const submission = answerByAssignment.get(asg.id) ?? null;
            const status:
              | 'approved'
              | 'process'
              | 'rejected'
              | 'not_submitted' = !submission
              ? 'not_submitted'
              : submission.process === 'approved'
                ? 'approved'
                : submission.process === 'rejected'
                  ? 'rejected'
                  : 'process';

            wAssignmentsTotal += 1;
            if (submission) wAssignmentsSubmitted += 1;
            if (status === 'approved') wAssignmentsApproved += 1;

            return {
              id: asg.id,
              title: asg.title,
              file: asg.file,
              status,
              submission,
            };
          },
        );

        return {
          id: s.id,
          sessionOrder: s.sessionOrder,
          topic: s.topic,
          date: s.date,
          startTime: s.startTime,
          endTime: s.endTime,
          location: s.location,
          isUnlocked: sp?.isAttended === true,
          hasAttendance,
          attendance,
          logbookDone,
          logbook,
          assignments: sessionAssignments,
        };
      });

      const weekQuizzesRaw = quizzesByWeek.get(w.id) ?? [];
      let wQuizzesPassed = 0;

      const quizzes = weekQuizzesRaw.map((q) => {
        const qp = qpByQuiz.get(q.id) ?? null;
        const quizScores = scoresByQuiz.get(q.id) ?? [];
        const attemptsCount = quizScores.length;
        const bestScore =
          attemptsCount > 0
            ? Math.max(...quizScores.map((sc) => Number(sc.score)))
            : null;
        const latestScore =
          attemptsCount > 0 ? Number(quizScores[0].score) : null;
        const latestScoreAt =
          attemptsCount > 0 ? quizScores[0].createdAt : null;
        const passed = bestScore !== null && bestScore >= q.minScore;
        if (passed) wQuizzesPassed += 1;

        return {
          id: q.id,
          quizName: q.quizName,
          minScore: q.minScore,
          duration: q.duration,
          isUnlocked: qp?.process === true,
          attemptsCount,
          bestScore,
          latestScore,
          latestScoreAt,
          passed,
        };
      });

      totalSessions += sessions.length;
      totalSessionsAttended += wSessionsAttended;
      totalAssignments += wAssignmentsTotal;
      totalAssignmentsSubmitted += wAssignmentsSubmitted;
      totalAssignmentsApproved += wAssignmentsApproved;
      totalQuizzes += quizzes.length;
      totalQuizzesPassed += wQuizzesPassed;

      const status: 'completed' | 'in_progress' | 'locked' = isCompleted
        ? 'completed'
        : isUnlocked
          ? 'in_progress'
          : 'locked';

      return {
        id: w.id,
        weekNumber: w.weekNumber,
        description: w.description,
        isFinal: w.isFinal,
        isUnlocked,
        isCompleted,
        status,
        isDefaultOpen: false,
        weekSummary: {
          sessionsTotal: sessions.length,
          sessionsAttended: wSessionsAttended,
          assignmentsTotal: wAssignmentsTotal,
          assignmentsSubmitted: wAssignmentsSubmitted,
          assignmentsApproved: wAssignmentsApproved,
          logbooksTotal: wLogbooksTotal,
          logbooksApproved: wLogbooksApproved,
          quizzesTotal: quizzes.length,
          quizzesPassed: wQuizzesPassed,
        },
        sessions,
        quizzes,
      };
    });

    const currentWeekIdx = weeks.findIndex((w) => w.status === 'in_progress');
    if (currentWeekIdx >= 0) {
      weeks[currentWeekIdx].isDefaultOpen = true;
    } else if (weeks.length > 0) {
      weeks[0].isDefaultOpen = true;
    }

    const weeksTotal = weeks.length;
    const weeksPercent = pct(weeksCompleted, weeksTotal);
    const currentWeek = currentWeekIdx >= 0 ? weeks[currentWeekIdx] : null;
    const hasAnyActivity =
      totalSessionsAttended > 0 ||
      totalAssignmentsSubmitted > 0 ||
      totalLogbooks > 0 ||
      scores.length > 0 ||
      weeksCompleted > 0 ||
      Boolean(finalAssignmentSubmission);

    const overallStatus: 'completed' | 'in_progress' | 'not_started' =
      enrollment.progress
        ? 'completed'
        : hasAnyActivity
          ? 'in_progress'
          : 'not_started';

    const currentLabel = enrollment.progress
      ? 'Completed'
      : currentWeek
        ? `Week ${currentWeek.weekNumber}`
        : weeksTotal > 0 && weeksCompleted === weeksTotal
          ? 'All Weeks Completed'
          : 'Not Started';

    return {
      course,
      student,
      enrollment,
      caps,
      structure: 'weeks' as const,
      summary: {
        overallPercent: weeksPercent,
        overallStatus,
        currentLabel,
        weeksTotal,
        weeksCompleted,
        weeksPercent,
        sessionsTotal: totalSessions,
        sessionsAttended: totalSessionsAttended,
        sessionsPercent: pct(totalSessionsAttended, totalSessions),
        assignmentsTotal: totalAssignments,
        assignmentsSubmitted: totalAssignmentsSubmitted,
        assignmentsApproved: totalAssignmentsApproved,
        assignmentsPercent: pct(totalAssignmentsApproved, totalAssignments),
        quizzesTotal: totalQuizzes,
        quizzesPassed: totalQuizzesPassed,
        quizzesPercent: pct(totalQuizzesPassed, totalQuizzes),
        logbooksTotal: totalLogbooks,
        logbooksApproved: totalLogbooksApproved,
        logbooksRejected: totalLogbooksRejected,
        logbooksInReview: Math.max(
          0,
          totalLogbooks - totalLogbooksApproved - totalLogbooksRejected,
        ),
        logbooksPercent: pct(totalLogbooksApproved, totalLogbooks),
        syllabusTotal: 0,
        syllabusCompleted: 0,
        syllabusPercent: 0,
      },
      weeks,
      syllabusItems: [],
      finalAssignment,
      finalAssignmentSubmission,
      portfolio,
      certificate,
    };
  }

  private sanitizeProgressStudent(student: User) {
    return {
      id: student.id,
      username: student.username,
      email: student.email,
      profile: student.profile ?? null,
    };
  }

  async getCourseUserProgressJson(courseId: string, userId: string) {
    const data = await this.getCourseUserProgress(courseId, userId);
    return {
      course: {
        id: data.course.id,
        name: data.course.name,
        category: data.course.category?.name ?? null,
        courseType: data.course.courseType?.nameClassesType ?? null,
        programType: data.course.programType ?? null,
      },
      caps: data.caps,
      structure: data.structure,
      finalAssignment: data.finalAssignment
        ? { id: data.finalAssignment.id, title: data.finalAssignment.title }
        : null,
      users: [
        {
          student: this.sanitizeProgressStudent(data.student),
          enrollment: {
            id: data.enrollment.id,
            progress: data.enrollment.progress,
            enrolledAt: data.enrollment.enrolledAt,
          },
          summary: data.summary,
          weeks: data.weeks,
          syllabusItems: data.syllabusItems,
          finalAssignmentSubmission: data.finalAssignmentSubmission
            ? {
                status: data.finalAssignmentSubmission.status,
                createdAt: data.finalAssignmentSubmission.createdAt,
              }
            : null,
          portfolio: data.portfolio
            ? {
                title: data.portfolio.title,
                link: data.portfolio.link,
                createdAt: data.portfolio.createdAt,
              }
            : null,
          certificate: data.certificate
            ? {
                noCertificate: data.certificate.noCertificate,
                createdAt: data.certificate.createdAt,
              }
            : null,
        },
      ],
    };
  }

  async getCourseAllUsersProgress(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['category', 'courseType'],
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const enrollments = await this.userCourseRepository.find({
      where: { course: { id: courseId } },
      relations: ['user'],
      order: { enrolledAt: 'ASC' },
    });

    const caps = capabilitiesForCourse(course);
    const em = this.courseRepository.manager;
    const pct = (done: number, total: number) =>
      total > 0 ? Math.round((done / total) * 100) : 0;

    const validEnrollments = enrollments.filter((e) => Boolean(e.user?.id));
    const userIds = validEnrollments.map((e) => e.user.id);

    const finalAssignment = caps.finalAssignment
      ? await this.finalAssignmentService.findByCourse(courseId)
      : null;

    if (userIds.length === 0) {
      return {
        course: {
          id: course.id,
          name: course.name,
          category: course.category?.name ?? null,
          courseType: course.courseType?.nameClassesType ?? null,
          programType: course.programType ?? null,
        },
        caps,
        structure:
          caps.structure === 'syllabus'
            ? ('syllabus' as const)
            : ('weeks' as const),
        finalAssignment: finalAssignment
          ? { id: finalAssignment.id, title: finalAssignment.title }
          : null,
        users: [],
      };
    }

    const [portfolios, certificates, finalSubmissions] = await Promise.all([
      this.portfolioRepository
        .createQueryBuilder('p')
        .innerJoinAndSelect('p.user', 'u')
        .where('p.courseId = :courseId', { courseId })
        .andWhere('u.id IN (:...userIds)', { userIds })
        .orderBy('p.createdAt', 'DESC')
        .getMany(),
      em
        .getRepository(Certificates)
        .createQueryBuilder('c')
        .innerJoinAndSelect('c.user', 'u')
        .where('c.courseId = :courseId', { courseId })
        .andWhere('u.id IN (:...userIds)', { userIds })
        .orderBy('c.createdAt', 'DESC')
        .getMany(),
      caps.finalAssignment && finalAssignment?.id
        ? this.finalAssignmentService.getSubmissions(finalAssignment.id)
        : Promise.resolve([]),
    ]);

    const portfolioByUser = new Map<string, Portofolios>();
    for (const p of portfolios) {
      if (p.user?.id && !portfolioByUser.has(p.user.id)) {
        portfolioByUser.set(p.user.id, p);
      }
    }

    const certByUser = new Map<string, Certificates>();
    for (const c of certificates) {
      if (c.user?.id && !certByUser.has(c.user.id)) {
        certByUser.set(c.user.id, c);
      }
    }

    const finalSubByUser = new Map<
      string,
      { status: string; createdAt: Date }
    >();
    for (const fs of finalSubmissions) {
      const uid =
        fs.userId || (fs as unknown as { user?: { id?: string } }).user?.id;
      if (uid && !finalSubByUser.has(uid)) {
        finalSubByUser.set(uid, {
          status: fs.status,
          createdAt: fs.createdAt,
        });
      }
    }

    if (caps.structure === 'syllabus') {
      const syllabuses = await em.getRepository(Syllabus).find({
        where: { course: { id: courseId } },
        order: { syllabusNumber: 'ASC', createdAt: 'ASC' },
        relations: ['quiz', 'materials'],
      });

      const quizIds = syllabuses
        .flatMap((s) => s.quiz || [])
        .map((q) => q.id)
        .filter(Boolean);

      const allScores =
        quizIds.length > 0
          ? await em
              .getRepository(Score)
              .createQueryBuilder('score')
              .innerJoinAndSelect('score.quiz', 'quiz')
              .innerJoinAndSelect('score.user', 'user')
              .where('quiz.id IN (:...quizIds)', { quizIds })
              .andWhere('user.id IN (:...userIds)', { userIds })
              .orderBy('score.createdAt', 'DESC')
              .getMany()
          : [];

      const scoresByUserQuiz = new Map<string, Score[]>();
      for (const sc of allScores) {
        const uid = sc.user?.id;
        const qid = sc.quiz?.id;
        if (!uid || !qid) continue;
        const key = `${uid}:${qid}`;
        const list = scoresByUserQuiz.get(key) ?? [];
        list.push(sc);
        scoresByUserQuiz.set(key, list);
      }

      const users = validEnrollments.map((enrollment) => {
        const student = enrollment.user;
        const uid = student.id;
        let previousPassed = true;
        let quizzesTotal = 0;
        let quizzesPassed = 0;
        let syllabusCompleted = 0;
        let hasAnyActivity = false;

        const syllabusItems = syllabuses.map((s, idx) => {
          const quiz = s.quiz?.[0] ?? null;
          const minScore = quiz?.minScore ?? 80;
          const matchingScores = quiz
            ? (scoresByUserQuiz.get(`${uid}:${quiz.id}`) ?? [])
            : [];
          const attemptsCount = matchingScores.length;
          const bestScore =
            attemptsCount > 0
              ? Math.max(...matchingScores.map((sc) => Number(sc.score)))
              : null;
          const latestScore =
            attemptsCount > 0 ? Number(matchingScores[0].score) : null;
          const latestScoreAt =
            attemptsCount > 0 ? matchingScores[0].createdAt : null;

          if (attemptsCount > 0) hasAnyActivity = true;

          const isUnlocked = idx === 0 ? true : previousPassed;
          const isPassed =
            isUnlocked && quiz
              ? bestScore !== null && bestScore >= minScore
              : false;

          if (quiz) {
            quizzesTotal += 1;
            if (isPassed) quizzesPassed += 1;
          }
          if (isPassed) syllabusCompleted += 1;
          previousPassed = isUnlocked && isPassed;

          const status: 'completed' | 'in_progress' | 'locked' = isPassed
            ? 'completed'
            : isUnlocked
              ? 'in_progress'
              : 'locked';

          return {
            id: s.id,
            syllabusNumber: s.syllabusNumber,
            title: s.title,
            description: s.description,
            isFinal: s.isFinal,
            materialsCount: s.materials?.length ?? 0,
            isUnlocked,
            isPassed,
            isCompleted: isPassed,
            status,
            quiz: quiz
              ? {
                  id: quiz.id,
                  quizName: quiz.quizName,
                  minScore,
                  duration: quiz.duration,
                  attemptsCount,
                  bestScore,
                  latestScore,
                  latestScoreAt,
                  passed: bestScore !== null && bestScore >= minScore,
                }
              : null,
          };
        });

        const currentItem = syllabusItems.find(
          (item) => item.status === 'in_progress',
        );
        const syllabusTotal = syllabusItems.length;
        const syllabusPercent = pct(syllabusCompleted, syllabusTotal);
        const overallStatus: 'completed' | 'in_progress' | 'not_started' =
          enrollment.progress
            ? 'completed'
            : syllabusCompleted > 0 || hasAnyActivity
              ? 'in_progress'
              : 'not_started';
        const currentLabel = enrollment.progress
          ? 'Completed'
          : currentItem
            ? `Syllabus ${currentItem.syllabusNumber}`
            : syllabusTotal > 0 && syllabusCompleted === syllabusTotal
              ? 'All Syllabus Completed'
              : 'Not Started';

        const p = portfolioByUser.get(uid) ?? null;
        const c = certByUser.get(uid) ?? null;
        const fs = finalSubByUser.get(uid) ?? null;

        return {
          student: this.sanitizeProgressStudent(student),
          enrollment: {
            id: enrollment.id,
            progress: enrollment.progress,
            enrolledAt: enrollment.enrolledAt,
          },
          summary: {
            overallPercent: syllabusPercent,
            overallStatus,
            currentLabel,
            syllabusTotal,
            syllabusCompleted,
            syllabusPercent,
            quizzesTotal,
            quizzesPassed,
            quizzesPercent: pct(quizzesPassed, quizzesTotal),
            weeksTotal: 0,
            weeksCompleted: 0,
            weeksPercent: 0,
            sessionsTotal: 0,
            sessionsAttended: 0,
            sessionsPercent: 0,
            assignmentsTotal: 0,
            assignmentsSubmitted: 0,
            assignmentsApproved: 0,
            assignmentsPercent: 0,
            logbooksTotal: 0,
            logbooksApproved: 0,
            logbooksInReview: 0,
            logbooksRejected: 0,
            logbooksPercent: 0,
          },
          weeks: [],
          syllabusItems,
          finalAssignmentSubmission: fs,
          portfolio: p
            ? { title: p.title, link: p.link, createdAt: p.createdAt }
            : null,
          certificate: c
            ? { noCertificate: c.noCertificate, createdAt: c.createdAt }
            : null,
        };
      });

      return {
        course: {
          id: course.id,
          name: course.name,
          category: course.category?.name ?? null,
          courseType: course.courseType?.nameClassesType ?? null,
          programType: course.programType ?? null,
        },
        caps,
        structure: 'syllabus' as const,
        finalAssignment: finalAssignment
          ? { id: finalAssignment.id, title: finalAssignment.title }
          : null,
        users,
      };
    }

    // Bootcamp & LPK (structure === 'weeks')
    const rawWeeks = await this.weeksRepository.find({
      where: { course: { id: courseId } },
      order: { weekNumber: 'ASC' },
    });
    const weekIds = rawWeeks.map((w) => w.id);

    const [weekProgresses, rawSessions, rawQuizzes] =
      weekIds.length > 0
        ? await Promise.all([
            this.weekProgressRepository
              .createQueryBuilder('wp')
              .innerJoinAndSelect('wp.week', 'w')
              .innerJoinAndSelect('wp.user', 'u')
              .where('w.id IN (:...weekIds)', { weekIds })
              .andWhere('u.id IN (:...userIds)', { userIds })
              .getMany(),
            this.sessionRepository
              .createQueryBuilder('s')
              .innerJoinAndSelect('s.weeks', 'w')
              .where('w.id IN (:...weekIds)', { weekIds })
              .orderBy('s.sessionOrder', 'ASC')
              .addOrderBy('s.createdAt', 'ASC')
              .getMany(),
            this.quizRepository
              .createQueryBuilder('q')
              .innerJoinAndSelect('q.weeks', 'w')
              .where('w.id IN (:...weekIds)', { weekIds })
              .orderBy('q.createdAt', 'ASC')
              .getMany(),
          ])
        : [[], [], []];

    const sessionIds = rawSessions.map((s) => s.id);
    const quizIds = rawQuizzes.map((q) => q.id);

    const [
      sessionProgresses,
      attendances,
      logbooks,
      assignments,
      quizProgresses,
      scores,
    ] = await Promise.all([
      sessionIds.length > 0
        ? this.sessionProgressRepository
            .createQueryBuilder('sp')
            .innerJoinAndSelect('sp.session', 's')
            .innerJoinAndSelect('sp.user', 'u')
            .where('s.id IN (:...sessionIds)', { sessionIds })
            .andWhere('u.id IN (:...userIds)', { userIds })
            .getMany()
        : Promise.resolve([]),
      sessionIds.length > 0
        ? em
            .getRepository(Attendance)
            .createQueryBuilder('a')
            .innerJoinAndSelect('a.session', 's')
            .innerJoinAndSelect('a.user', 'u')
            .where('s.id IN (:...sessionIds)', { sessionIds })
            .andWhere('u.id IN (:...userIds)', { userIds })
            .orderBy('a.createdAt', 'DESC')
            .getMany()
        : Promise.resolve([]),
      sessionIds.length > 0
        ? em
            .getRepository(Logbook)
            .createQueryBuilder('l')
            .innerJoinAndSelect('l.session', 's')
            .innerJoinAndSelect('l.user', 'u')
            .where('s.id IN (:...sessionIds)', { sessionIds })
            .andWhere('u.id IN (:...userIds)', { userIds })
            .orderBy('l.createdAt', 'DESC')
            .getMany()
        : Promise.resolve([]),
      sessionIds.length > 0
        ? em
            .getRepository(Assignment)
            .createQueryBuilder('asg')
            .innerJoinAndSelect('asg.session', 's')
            .where('s.id IN (:...sessionIds)', { sessionIds })
            .orderBy('asg.createdAt', 'ASC')
            .getMany()
        : Promise.resolve([]),
      quizIds.length > 0
        ? em
            .getRepository(QuizProgress)
            .createQueryBuilder('qp')
            .innerJoinAndSelect('qp.quiz', 'q')
            .innerJoinAndSelect('qp.user', 'u')
            .where('q.id IN (:...quizIds)', { quizIds })
            .andWhere('u.id IN (:...userIds)', { userIds })
            .getMany()
        : Promise.resolve([]),
      quizIds.length > 0
        ? em
            .getRepository(Score)
            .createQueryBuilder('sc')
            .innerJoinAndSelect('sc.quiz', 'q')
            .innerJoinAndSelect('sc.user', 'u')
            .where('q.id IN (:...quizIds)', { quizIds })
            .andWhere('u.id IN (:...userIds)', { userIds })
            .orderBy('sc.createdAt', 'DESC')
            .getMany()
        : Promise.resolve([]),
    ]);

    const assignmentIds = assignments.map((a) => a.id);
    const answerTasks =
      assignmentIds.length > 0
        ? await em
            .getRepository(AnswerTask)
            .createQueryBuilder('at')
            .innerJoinAndSelect('at.task', 'asg')
            .innerJoinAndSelect('at.user', 'u')
            .where('asg.id IN (:...assignmentIds)', { assignmentIds })
            .andWhere('u.id IN (:...userIds)', { userIds })
            .orderBy('at.createdAt', 'DESC')
            .getMany()
        : [];

    const wpByUserWeek = new Map<string, WeekProgress>();
    for (const wp of weekProgresses) {
      if (wp.user?.id && wp.week?.id) {
        const key = `${wp.user.id}:${wp.week.id}`;
        if (!wpByUserWeek.has(key)) wpByUserWeek.set(key, wp);
      }
    }

    const spByUserSession = new Map<string, SessionProgress>();
    for (const sp of sessionProgresses) {
      if (sp.user?.id && sp.session?.id) {
        const key = `${sp.user.id}:${sp.session.id}`;
        if (!spByUserSession.has(key)) spByUserSession.set(key, sp);
      }
    }

    const attByUserSession = new Map<string, Attendance>();
    for (const a of attendances) {
      if (a.user?.id && a.session?.id) {
        const key = `${a.user.id}:${a.session.id}`;
        if (!attByUserSession.has(key)) attByUserSession.set(key, a);
      }
    }

    const lbByUserSession = new Map<string, Logbook>();
    for (const l of logbooks) {
      if (l.user?.id && l.session?.id) {
        const key = `${l.user.id}:${l.session.id}`;
        if (!lbByUserSession.has(key)) lbByUserSession.set(key, l);
      }
    }

    const ansByUserAssignment = new Map<string, AnswerTask>();
    for (const at of answerTasks) {
      if (at.user?.id && at.task?.id) {
        const key = `${at.user.id}:${at.task.id}`;
        if (!ansByUserAssignment.has(key)) ansByUserAssignment.set(key, at);
      }
    }

    const qpByUserQuiz = new Map<string, QuizProgress>();
    for (const qp of quizProgresses) {
      if (qp.user?.id && qp.quiz?.id) {
        const key = `${qp.user.id}:${qp.quiz.id}`;
        if (!qpByUserQuiz.has(key)) qpByUserQuiz.set(key, qp);
      }
    }

    const scoresByUserQuiz = new Map<string, Score[]>();
    for (const sc of scores) {
      if (sc.user?.id && sc.quiz?.id) {
        const key = `${sc.user.id}:${sc.quiz.id}`;
        const list = scoresByUserQuiz.get(key) ?? [];
        list.push(sc);
        scoresByUserQuiz.set(key, list);
      }
    }

    const assignmentsBySession = new Map<string, Assignment[]>();
    for (const asg of assignments) {
      const sId = asg.session?.id;
      if (!sId) continue;
      const list = assignmentsBySession.get(sId) ?? [];
      list.push(asg);
      assignmentsBySession.set(sId, list);
    }

    const sessionsByWeek = new Map<string, Session[]>();
    for (const s of rawSessions) {
      const wId = s.weeks?.id;
      if (!wId) continue;
      const list = sessionsByWeek.get(wId) ?? [];
      list.push(s);
      sessionsByWeek.set(wId, list);
    }

    const quizzesByWeek = new Map<string, Quiz[]>();
    for (const q of rawQuizzes) {
      const wId = q.weeks?.id;
      if (!wId) continue;
      const list = quizzesByWeek.get(wId) ?? [];
      list.push(q);
      quizzesByWeek.set(wId, list);
    }

    const users = validEnrollments.map((enrollment) => {
      const student = enrollment.user;
      const uid = student.id;
      let weeksCompleted = 0;
      let totalSessions = 0;
      let totalSessionsAttended = 0;
      let totalAssignments = 0;
      let totalAssignmentsSubmitted = 0;
      let totalAssignmentsApproved = 0;
      let totalQuizzes = 0;
      let totalQuizzesPassed = 0;
      let totalLogbooks = 0;
      let totalLogbooksApproved = 0;
      let totalLogbooksRejected = 0;
      let userScoreCount = 0;

      const weeks = rawWeeks.map((w) => {
        const wp = wpByUserWeek.get(`${uid}:${w.id}`) ?? null;
        const isUnlocked = wp?.process === true;
        const isCompleted = wp?.quiz === true;
        if (isCompleted) weeksCompleted += 1;

        const weekSessionsRaw = sessionsByWeek.get(w.id) ?? [];
        let wSessionsAttended = 0;
        let wAssignmentsTotal = 0;
        let wAssignmentsSubmitted = 0;
        let wAssignmentsApproved = 0;
        let wLogbooksTotal = 0;
        let wLogbooksApproved = 0;

        const sessions = weekSessionsRaw.map((s) => {
          const sp = spByUserSession.get(`${uid}:${s.id}`) ?? null;
          const attendance = attByUserSession.get(`${uid}:${s.id}`) ?? null;
          const logbook = lbByUserSession.get(`${uid}:${s.id}`) ?? null;
          const hasAttendance = Boolean(attendance);
          const logbookDone =
            sp?.logbook === true || logbook?.process === 'approved';

          if (hasAttendance) wSessionsAttended += 1;
          if (logbook) {
            wLogbooksTotal += 1;
            totalLogbooks += 1;
            if (logbook.process === 'approved') {
              wLogbooksApproved += 1;
              totalLogbooksApproved += 1;
            } else if (logbook.process === 'rejected') {
              totalLogbooksRejected += 1;
            }
          }

          const sessionAssignments = (assignmentsBySession.get(s.id) ?? []).map(
            (asg) => {
              const submission =
                ansByUserAssignment.get(`${uid}:${asg.id}`) ?? null;
              const status:
                | 'approved'
                | 'process'
                | 'rejected'
                | 'not_submitted' = !submission
                ? 'not_submitted'
                : submission.process === 'approved'
                  ? 'approved'
                  : submission.process === 'rejected'
                    ? 'rejected'
                    : 'process';

              wAssignmentsTotal += 1;
              if (submission) wAssignmentsSubmitted += 1;
              if (status === 'approved') wAssignmentsApproved += 1;

              return {
                id: asg.id,
                title: asg.title,
                status,
                submittedAt: submission?.createdAt ?? null,
              };
            },
          );

          return {
            id: s.id,
            sessionOrder: s.sessionOrder,
            topic: s.topic,
            date: s.date,
            isUnlocked: sp?.isAttended === true,
            hasAttendance,
            attendance: attendance
              ? {
                  status: attendance.status,
                  attendanceTime: attendance.attendanceTime,
                }
              : null,
            logbookDone,
            logbook: logbook
              ? { process: logbook.process, createdAt: logbook.createdAt }
              : null,
            assignments: sessionAssignments,
          };
        });

        const weekQuizzesRaw = quizzesByWeek.get(w.id) ?? [];
        let wQuizzesPassed = 0;

        const quizzes = weekQuizzesRaw.map((q) => {
          const qp = qpByUserQuiz.get(`${uid}:${q.id}`) ?? null;
          const quizScores = scoresByUserQuiz.get(`${uid}:${q.id}`) ?? [];
          const attemptsCount = quizScores.length;
          userScoreCount += attemptsCount;
          const bestScore =
            attemptsCount > 0
              ? Math.max(...quizScores.map((sc) => Number(sc.score)))
              : null;
          const latestScore =
            attemptsCount > 0 ? Number(quizScores[0].score) : null;
          const latestScoreAt =
            attemptsCount > 0 ? quizScores[0].createdAt : null;
          const passed = bestScore !== null && bestScore >= q.minScore;
          if (passed) wQuizzesPassed += 1;

          return {
            id: q.id,
            quizName: q.quizName,
            minScore: q.minScore,
            duration: q.duration,
            isUnlocked: qp?.process === true,
            attemptsCount,
            bestScore,
            latestScore,
            latestScoreAt,
            passed,
          };
        });

        totalSessions += sessions.length;
        totalSessionsAttended += wSessionsAttended;
        totalAssignments += wAssignmentsTotal;
        totalAssignmentsSubmitted += wAssignmentsSubmitted;
        totalAssignmentsApproved += wAssignmentsApproved;
        totalQuizzes += quizzes.length;
        totalQuizzesPassed += wQuizzesPassed;

        const status: 'completed' | 'in_progress' | 'locked' = isCompleted
          ? 'completed'
          : isUnlocked
            ? 'in_progress'
            : 'locked';

        return {
          id: w.id,
          weekNumber: w.weekNumber,
          description: w.description,
          isFinal: w.isFinal,
          isUnlocked,
          isCompleted,
          status,
          weekSummary: {
            sessionsTotal: sessions.length,
            sessionsAttended: wSessionsAttended,
            assignmentsTotal: wAssignmentsTotal,
            assignmentsSubmitted: wAssignmentsSubmitted,
            assignmentsApproved: wAssignmentsApproved,
            logbooksTotal: wLogbooksTotal,
            logbooksApproved: wLogbooksApproved,
            quizzesTotal: quizzes.length,
            quizzesPassed: wQuizzesPassed,
          },
          sessions,
          quizzes,
        };
      });

      const currentWeek = weeks.find((w) => w.status === 'in_progress') ?? null;
      const weeksTotal = weeks.length;
      const weeksPercent = pct(weeksCompleted, weeksTotal);
      const fs = finalSubByUser.get(uid) ?? null;
      const p = portfolioByUser.get(uid) ?? null;
      const c = certByUser.get(uid) ?? null;

      const hasAnyActivity =
        totalSessionsAttended > 0 ||
        totalAssignmentsSubmitted > 0 ||
        totalLogbooks > 0 ||
        userScoreCount > 0 ||
        weeksCompleted > 0 ||
        Boolean(fs);

      const overallStatus: 'completed' | 'in_progress' | 'not_started' =
        enrollment.progress
          ? 'completed'
          : hasAnyActivity
            ? 'in_progress'
            : 'not_started';

      const currentLabel = enrollment.progress
        ? 'Completed'
        : currentWeek
          ? `Week ${currentWeek.weekNumber}`
          : weeksTotal > 0 && weeksCompleted === weeksTotal
            ? 'All Weeks Completed'
            : 'Not Started';

      return {
        student: this.sanitizeProgressStudent(student),
        enrollment: {
          id: enrollment.id,
          progress: enrollment.progress,
          enrolledAt: enrollment.enrolledAt,
        },
        summary: {
          overallPercent: weeksPercent,
          overallStatus,
          currentLabel,
          weeksTotal,
          weeksCompleted,
          weeksPercent,
          sessionsTotal: totalSessions,
          sessionsAttended: totalSessionsAttended,
          sessionsPercent: pct(totalSessionsAttended, totalSessions),
          assignmentsTotal: totalAssignments,
          assignmentsSubmitted: totalAssignmentsSubmitted,
          assignmentsApproved: totalAssignmentsApproved,
          assignmentsPercent: pct(totalAssignmentsApproved, totalAssignments),
          quizzesTotal: totalQuizzes,
          quizzesPassed: totalQuizzesPassed,
          quizzesPercent: pct(totalQuizzesPassed, totalQuizzes),
          logbooksTotal: totalLogbooks,
          logbooksApproved: totalLogbooksApproved,
          logbooksRejected: totalLogbooksRejected,
          logbooksInReview: Math.max(
            0,
            totalLogbooks - totalLogbooksApproved - totalLogbooksRejected,
          ),
          logbooksPercent: pct(totalLogbooksApproved, totalLogbooks),
          syllabusTotal: 0,
          syllabusCompleted: 0,
          syllabusPercent: 0,
        },
        weeks,
        syllabusItems: [],
        finalAssignmentSubmission: fs,
        portfolio: p
          ? { title: p.title, link: p.link, createdAt: p.createdAt }
          : null,
        certificate: c
          ? { noCertificate: c.noCertificate, createdAt: c.createdAt }
          : null,
      };
    });

    return {
      course: {
        id: course.id,
        name: course.name,
        category: course.category?.name ?? null,
        courseType: course.courseType?.nameClassesType ?? null,
        programType: course.programType ?? null,
      },
      caps,
      structure: 'weeks' as const,
      finalAssignment: finalAssignment
        ? { id: finalAssignment.id, title: finalAssignment.title }
        : null,
      users,
    };
  }
}
