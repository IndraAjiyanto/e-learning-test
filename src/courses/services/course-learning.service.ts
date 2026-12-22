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
}
