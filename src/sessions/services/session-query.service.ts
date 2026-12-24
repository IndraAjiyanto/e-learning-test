import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AnswerTask } from 'src/entities/answer_task.entity';
import { Assignment } from 'src/entities/assignment.entity';
import { Attendance } from 'src/entities/attendance.entity';
import { Course } from 'src/entities/course.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { MentorLogbook } from 'src/entities/mentor_logbook.entity';
import { Question } from 'src/entities/question.entity';
import { Score } from 'src/entities/score.entity';
import { Session } from 'src/entities/session.entity';
import { User } from 'src/entities/user.entity';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { MaterialService } from 'src/materials/material.service';
import { Repository } from 'typeorm';
import {
  extractUniqueLogbookUserIds,
  mapAssignmentsWithApprovalFlag,
  mapLogbooksWithDeleteFlag,
  mapStudentsWithAttendanceDeleteFlag,
} from '../mappers/session.mapper';
import {
  SessionAssignmentItem,
  SessionDetailViewData,
  SessionEditFormViewData,
  SessionLogbookItem,
  SessionStudentAttendanceItem,
} from '../sessions.types';

@Injectable()
export class SessionQueryService {
  constructor(
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(Weeks)
    private readonly weeksRepository: Repository<Weeks>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Logbook)
    private readonly logBookRepository: Repository<Logbook>,

    @InjectRepository(Question)
    private readonly questionRepository: Repository<Question>,

    @InjectRepository(MentorLogbook)
    private readonly mentorLogbookRepository: Repository<MentorLogbook>,

    @InjectRepository(WeekProgress)
    private readonly weekProgressRepository: Repository<WeekProgress>,

    @InjectRepository(Assignment)
    private readonly assignmentRepository: Repository<Assignment>,

    @InjectRepository(AnswerTask)
    private readonly answerTaskRepository: Repository<AnswerTask>,

    @InjectRepository(Attendance)
    private readonly attendanceRepository: Repository<Attendance>,

    @InjectRepository(Score)
    private readonly scoreRepository: Repository<Score>,

    private readonly materialService: MaterialService,
  ) {}

  async findCourse(courseId: string) {
    return await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['weeks'],
    });
  }

  async findAllCourses() {
    return await this.courseRepository.find();
  }

  async findWeekSessions(weeksId: string): Promise<number> {
    const weeks = await this.weeksRepository.findOne({
      where: { id: weeksId },
    });
    if (!weeks) {
      throw new NotFoundException('weeks ini tidak ada');
    }
    const lastSession = await this.sessionRepository
      .createQueryBuilder('session')
      .where('session.weeksId = :weeksId', { weeksId })
      .andWhere('session.sessionOrder IS NOT NULL')
      .orderBy('session.sessionOrder', 'DESC')
      .getOne();

    return lastSession ? lastSession.sessionOrder : 0;
  }

  async findSessionByUser(sessionId: string, userId: string) {
    return await this.sessionRepository.findOne({
      where: {
        id: sessionId,
        logbooks: { user: { id: userId } },
        attendances: { user: { id: userId } },
        assignments: { taskAnswers: { user: { id: userId } } },
      },
      relations: [
        'weeks',
        'materials',
        'assignments',
        'assignments.taskAnswers',
        'assignments.taskAnswers.user',
        'logbooks',
        'logbooks.user',
        'attendances',
        'attendances.user',
      ],
    });
  }

  async findSession(weeksId: string) {
    const weeks = await this.weeksRepository.findOne({
      where: { id: weeksId },
      relations: ['session'],
    });
    if (!weeks) {
      throw new NotFoundException('weeks ini tidak ada');
    }
    return weeks.session;
  }

  async findFinalSessions(courseId: string) {
    return await this.sessionRepository
      .createQueryBuilder('session')
      .innerJoinAndSelect('session.weeks', 'weeks')
      .innerJoinAndSelect('weeks.course', 'course')
      .where('course.id = :courseId', { courseId })
      .andWhere('session.isFinal = :isFinal', { isFinal: true })
      .getMany();
  }

  async findSyllabus(courseId: string) {
    return await this.weeksRepository.find({
      where: { course: { id: courseId } },
      relations: ['session'],
    });
  }

  async findLastSession(weeksId: string) {
    return await this.sessionRepository.findOne({
      where: {
        weeks: { id: weeksId },
        isFinal: true,
      },
    });
  }

  async findTotalSession(courseId: string) {
    return await this.sessionRepository.count({
      where: {
        weeks: { course: { id: courseId } },
      },
    });
  }

  async getNextOrder(weeksId: string): Promise<number> {
    const lastSession = await this.findWeekSessions(weeksId);
    return lastSession + 1;
  }

  async findStudentsInCourse(
    courseId: string,
    sessionId: string,
  ): Promise<SessionStudentAttendanceItem[]> {
    const users = await this.userRepository.find({
      where: {
        userCourses: { course: { id: courseId } },
        absent: { session: { id: sessionId } },
      },
      relations: ['absent', 'biodata'],
      select: {
        id: true,
        username: true,
        email: true,
        profile: true,
        role: true,
        biodata: {
          id: true,
          fullName: true,
        },
        absent: {
          id: true,
          status: true,
          notes: true,
          createdAt: true,
        },
      },
    });

    if (users.length === 0) {
      return [];
    }

    const approvedLogbooks = await this.logBookRepository.find({
      where: {
        session: { id: sessionId },
        process: 'approved',
      },
      relations: ['user'],
      select: {
        id: true,
        user: {
          id: true,
        },
      },
    });

    const approvedUserIds = new Set(
      approvedLogbooks
        .map((lb) => lb.user?.id)
        .filter((id): id is string => Boolean(id)),
    );

    return mapStudentsWithAttendanceDeleteFlag(users, approvedUserIds);
  }

  async findSessionAttendances(
    sessionId: string,
  ): Promise<SessionStudentAttendanceItem[]> {
    const session = await this.findOne(sessionId);
    return await this.findStudentsInCourse(session.weeks.course.id, sessionId);
  }

  async findQuestions(sessionId: string) {
    return await this.questionRepository.find({
      where: { quiz: { id: sessionId } },
      relations: ['answers'],
    });
  }

  async findLogBook(sessionId: string): Promise<SessionLogbookItem[]> {
    const [currentSession, logbooks] = await Promise.all([
      this.sessionRepository.findOne({
        where: { id: sessionId },
        relations: ['weeks', 'weeks.course'],
      }),
      this.logBookRepository.find({
        where: { session: { id: sessionId } },
        relations: [
          'user',
          'user.biodata',
          'session',
          'session.weeks',
          'session.weeks.course',
        ],
        select: {
          id: true,
          activity: true,
          activityDetails: true,
          obstacles: true,
          documentation: true,
          process: true,
          createdAt: true,
          user: {
            id: true,
            username: true,
            email: true,
            profile: true,
            biodata: {
              id: true,
              fullName: true,
            },
          },
          session: {
            id: true,
            sessionOrder: true,
            weeks: {
              id: true,
              weekNumber: true,
              course: {
                id: true,
                name: true,
              },
            },
          },
        },
        order: { createdAt: 'DESC' },
      }),
    ]);

    if (logbooks.length === 0) {
      return [];
    }

    if (!currentSession?.weeks?.course) {
      return mapLogbooksWithDeleteFlag(logbooks, new Set<string>());
    }

    const userIds = extractUniqueLogbookUserIds(logbooks);
    if (userIds.length === 0) {
      return mapLogbooksWithDeleteFlag(logbooks, new Set<string>());
    }

    const courseId = currentSession.weeks.course.id;
    const currentWeekNumber = currentSession.weeks.weekNumber;
    const currentOrder = currentSession.sessionOrder;

    const subsequentSessions = await this.sessionRepository
      .createQueryBuilder('s')
      .innerJoin('s.weeks', 'w')
      .innerJoin('w.course', 'c')
      .where('c.id = :courseId', { courseId })
      .andWhere(
        '((w.weekNumber = :currentWeekNumber AND s.sessionOrder > :currentOrder) OR (w.weekNumber > :currentWeekNumber))',
        { currentWeekNumber, currentOrder },
      )
      .select(['s.id', 'w.id', 'w.weekNumber'])
      .getMany();

    const activeUserIds = new Set<string>();
    const activityQueries: Promise<Array<{ userId: string }>>[] = [];

    if (subsequentSessions.length > 0) {
      const subsequentSessionIds = subsequentSessions.map((s) => s.id);
      activityQueries.push(
        this.attendanceRepository
          .createQueryBuilder('a')
          .innerJoin('a.session', 's')
          .innerJoin('a.user', 'u')
          .where('s.id IN (:...subsequentSessionIds)', { subsequentSessionIds })
          .andWhere('u.id IN (:...userIds)', { userIds })
          .select('u.id', 'userId')
          .distinct(true)
          .getRawMany<{ userId: string }>(),

        this.logBookRepository
          .createQueryBuilder('lb')
          .innerJoin('lb.session', 's')
          .innerJoin('lb.user', 'u')
          .where('s.id IN (:...subsequentSessionIds)', { subsequentSessionIds })
          .andWhere('u.id IN (:...userIds)', { userIds })
          .select('u.id', 'userId')
          .distinct(true)
          .getRawMany<{ userId: string }>(),

        this.answerTaskRepository
          .createQueryBuilder('at')
          .innerJoin('at.task', 'asg')
          .innerJoin('asg.session', 's')
          .innerJoin('at.user', 'u')
          .where('s.id IN (:...subsequentSessionIds)', {
            subsequentSessionIds,
          })
          .andWhere('u.id IN (:...userIds)', { userIds })
          .select('u.id', 'userId')
          .distinct(true)
          .getRawMany<{ userId: string }>(),

        this.weekProgressRepository
          .createQueryBuilder('wp')
          .innerJoin('wp.week', 'w')
          .innerJoin('w.course', 'c')
          .innerJoin('wp.user', 'u')
          .where('c.id = :courseId', { courseId })
          .andWhere('w.weekNumber > :currentWeekNumber', { currentWeekNumber })
          .andWhere('u.id IN (:...userIds)', { userIds })
          .andWhere('wp.quiz = true')
          .select('u.id', 'userId')
          .distinct(true)
          .getRawMany<{ userId: string }>(),
      );
    }

    // If current session is final, also check if user has attempted/completed quiz in this week
    if (currentSession.isFinal && currentSession.weeks?.id) {
      activityQueries.push(
        this.scoreRepository
          .createQueryBuilder('sc')
          .innerJoin('sc.quiz', 'q')
          .innerJoin('q.weeks', 'w')
          .innerJoin('sc.user', 'u')
          .where('w.id = :weekId', { weekId: currentSession.weeks.id })
          .andWhere('u.id IN (:...userIds)', { userIds })
          .select('u.id', 'userId')
          .distinct(true)
          .getRawMany<{ userId: string }>(),
      );
    }

    if (activityQueries.length > 0) {
      const results = await Promise.all(activityQueries);
      results.forEach((rows) => {
        rows.forEach((row) => activeUserIds.add(row.userId));
      });
    }

    return mapLogbooksWithDeleteFlag(logbooks, activeUserIds);
  }

  async findLogBookMentor(sessionId: string) {
    return await this.mentorLogbookRepository.find({
      where: { session: { id: sessionId } },
      relations: [
        'user',
        'user.biodata',
        'session',
        'session.weeks',
        'session.weeks.course',
      ],
    });
  }

  async findTugas(sessionId: string): Promise<SessionAssignmentItem[]> {
    const assignments = await this.assignmentRepository.find({
      where: { session: { id: sessionId } },
    });

    if (assignments.length === 0) {
      return [];
    }

    const assignmentIds = assignments.map((a) => a.id);
    const approvedAnswers = await this.answerTaskRepository
      .createQueryBuilder('at')
      .select('at.taskId', 'taskId')
      .where('at.taskId IN (:...assignmentIds)', { assignmentIds })
      .andWhere("at.process = 'approved'")
      .groupBy('at.taskId')
      .getRawMany<{ taskId: string }>();

    const approvedAssignmentIds = new Set(
      approvedAnswers.map((item) => item.taskId),
    );

    return mapAssignmentsWithApprovalFlag(assignments, approvedAssignmentIds);
  }

  async findOne(id: string): Promise<Session> {
    const session = await this.sessionRepository.findOne({
      where: { id },
      relations: ['weeks', 'weeks.course'],
    });
    if (!session) {
      throw new NotFoundException(`Pertemuan tidak ditemukan`);
    }

    if (!session.weeks) {
      throw new NotFoundException('course tidak ditemukan');
    }

    return session;
  }

  async hasCompletedUser(sessionId: string): Promise<boolean> {
    const count = await this.logBookRepository.count({
      where: {
        session: { id: sessionId },
        process: 'approved',
      },
    });
    return count > 0;
  }

  async getEditFormViewData(id: string): Promise<SessionEditFormViewData> {
    const [session, course] = await Promise.all([
      this.findOne(id),
      this.findAllCourses(),
    ]);
    let maxSession = 0;
    if (session && session.weeks) {
      maxSession = await this.findWeekSessions(session.weeks.id);
    }
    return {
      course,
      session,
      maxSession,
    };
  }

  async getDetailViewData(sessionId: string): Promise<SessionDetailViewData> {
    const [session, hasCompletedUser] = await Promise.all([
      this.findOne(sessionId),
      this.hasCompletedUser(sessionId),
    ]);
    return {
      session,
      hasCompletedUser,
    };
  }

  async findSessionMaterialPdf(sessionId: string) {
    return await this.materialService.findMaterialPdf(sessionId);
  }

  async findSessionMaterialVideo(sessionId: string) {
    return await this.materialService.findMaterialVideo(sessionId);
  }

  async findSessionMaterialPpt(sessionId: string) {
    return await this.materialService.findMaterialPpt(sessionId);
  }
}
