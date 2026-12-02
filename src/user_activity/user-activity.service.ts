import { Injectable } from '@nestjs/common';
import { EventEmitter } from 'events';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import { Request } from 'express';
import {
  from,
  fromEvent,
  interval,
  merge,
  switchMap,
  debounceTime,
  map,
} from 'rxjs';
import { UserActivity } from 'src/entities/user_activity.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { Course } from 'src/entities/course.entity';
import { Session } from 'src/entities/session.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Material } from 'src/entities/materials.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { ActivityLog } from 'src/entities/activity_log.entity';
import { DailyStatistics } from 'src/entities/daily_statistics.entity';
import { FinalAssignment } from 'src/entities/final_assignment.entity';
import { User } from 'src/entities/user.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { Registration } from 'src/entities/registration.entity';
import { format, startOfDay, subDays } from 'date-fns';
import { matchLearningScope, ScopeContext } from './learning-scope';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const EVENT_LEARNING_UPDATED = 'learning.updated';

export interface ActiveParticipant {
  id: string;
  name: string;
  username: string;
  profile: string | null;
  email: string;
  loginAt: Date;
  lastSeenAt: Date;
  initials: string;
  program: string;
  courseId: string;
  courseName: string;
  activityLabel: string;
  isLearning: boolean;
  lastSeenHuman: string;
  bgColor: string;
  textColor: string;
}

export interface LearningParticipant {
  userId: string;
  name: string;
  initials: string;
  profile: string | null;
  email: string;
  courseId: string;
  courseName: string;
  activityLabel: string;
  lastSeenAt: Date;
  lastSeenHuman: string;
  bgColor: string;
  textColor: string;
  hasAttended: boolean;
  attendanceLabel: string;
  hasSubmittedAssignment: boolean;
  assignmentLabel: string;
  hasCompletedQuiz: boolean;
  quizLabel: string;
}

export interface WeeklyStat {
  key: string;
  label: string;
  login: number;
  active: number;
  mentor: number;
  learning: number;
  loginH: number;
  activeH: number;
  mentorH: number;
  learningH: number;
  max: number;
}

export interface TopCourseItem {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName: string;
  userCount: number;
  quota: number | null;
  percentage: number;
  rank: number;
}

const PALETTE = [
  { bg: '#EAF1FF', text: '#396FE8' },
  { bg: '#E8F8F2', text: '#1D9A6C' },
  { bg: '#FFF5E3', text: '#F2A43A' },
  { bg: '#F0ECFF', text: '#7B61D9' },
  { bg: '#FFEEF3', text: '#E0527B' },
  { bg: '#EAF7FC', text: '#1BA3C3' },
];

function colorFor(index: number) {
  return PALETTE[index % PALETTE.length];
}

@Injectable()
export class UserActivityService {
  private readonly events = new EventEmitter();
  private readonly touchThrottleMap = new Map<string, number>();
  private static readonly TOUCH_INTERVAL_MS = 60_000; // Throttle DB writes to max once per minute per user

  constructor(
    @InjectRepository(UserActivity)
    private readonly activityRepository: Repository<UserActivity>,
    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,
    @InjectRepository(Weeks)
    private readonly weeksRepository: Repository<Weeks>,
    @InjectRepository(Logbook)
    private readonly logbookRepository: Repository<Logbook>,
    @InjectRepository(Material)
    private readonly materialRepository: Repository<Material>,
    @InjectRepository(Syllabus)
    private readonly syllabusRepository: Repository<Syllabus>,
    @InjectRepository(ActivityLog)
    private readonly activityLogRepository: Repository<ActivityLog>,
    @InjectRepository(DailyStatistics)
    private readonly dailyStatsRepository: Repository<DailyStatistics>,
    @InjectRepository(FinalAssignment)
    private readonly finalAssignmentRepository: Repository<FinalAssignment>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Portofolios)
    private readonly portfolioRepository: Repository<Portofolios>,
    @InjectRepository(Registration)
    private readonly registrationRepository: Repository<Registration>,
  ) {
    this.events.setMaxListeners(0);
  }

  private scopeContext(): ScopeContext {
    return {
      sessionRepo: this.sessionRepository,
      quizRepo: this.quizRepository,
      weeksRepo: this.weeksRepository,
      logbookRepo: this.logbookRepository,
      materialRepo: this.materialRepository,
      userCourseRepo: this.userCourseRepository,
      syllabusRepo: this.syllabusRepository,
      finalAssignmentRepo: this.finalAssignmentRepository,
    };
  }

  async markActive(userId: string, sessionId?: string) {
    if (!userId) return;
    const now = new Date();
    const staleCutoff = new Date(Date.now() - 60 * 60 * 1000);

    let activity = await this.activityRepository.findOne({
      where: { userId },
    });

    let isNewLogin = false;
    if (!activity) {
      isNewLogin = true;
      activity = this.activityRepository.create({
        userId,
        sessionId: sessionId ?? null,
        currentCourseId: null,
        activityLabel: null,
        loginAt: now,
        lastSeenAt: now,
      });
    } else {
      const isStale =
        !activity.lastSeenAt ||
        activity.lastSeenAt.getTime() < staleCutoff.getTime();
      activity.sessionId = sessionId ?? activity.sessionId;
      activity.lastSeenAt = now;
      if (isStale) {
        isNewLogin = true;
        activity.loginAt = now;
      }
    }

    await this.activityRepository.save(activity);

    if (isNewLogin) {
      await this.activityLogRepository
        .save(
          this.activityLogRepository.create({
            userId,
            eventType: 'login',
            eventAt: now,
          }),
        )
        .catch(() => undefined);
    }

    this.events.emit(EVENT_LEARNING_UPDATED);
  }

  async touch(userId: string) {
    if (!userId) return;
    const now = Date.now();
    const lastTouch = this.touchThrottleMap.get(userId) || 0;
    if (now - lastTouch < UserActivityService.TOUCH_INTERVAL_MS) {
      return; // Skip DB update if touched within the last 60 seconds to avoid DB write bloat
    }
    this.touchThrottleMap.set(userId, now);
    await this.activityRepository
      .update({ userId }, { lastSeenAt: new Date(now) })
      .catch(() => undefined);
  }

  async markInactive(userId: string) {
    if (!userId) return;
    this.touchThrottleMap.delete(userId);
    await this.activityLogRepository
      .save(
        this.activityLogRepository.create({
          userId,
          eventType: 'logout',
          eventAt: new Date(),
        }),
      )
      .catch(() => undefined);
    await this.activityRepository.delete({ userId });
    this.events.emit(EVENT_LEARNING_UPDATED);
  }

  async purgeExpired(maxAgeMinutes = 120) {
    if (this.touchThrottleMap.size > 2000) {
      this.touchThrottleMap.clear();
    }
    const cutoff = new Date(Date.now() - maxAgeMinutes * 60 * 1000);
    const stale = await this.activityRepository.find({
      where: { lastSeenAt: LessThan(cutoff) },
    });

    if (stale.length === 0) return;

    const staleIds = stale.map((row) => row.id);
    await this.activityRepository.delete(staleIds);
    this.events.emit(EVENT_LEARNING_UPDATED);
  }

  /**
   * Dipanggil middleware global untuk setiap request.
   * - role 'user' + endpoint dalam scope pembelajaran  => set currentCourseId + label.
   * - role 'user' + navigasi eksplisit ke luar scope   => reset currentCourseId + label.
   * - role lain / background request non-exit         => cukup update lastSeenAt.
   */
  async handleRequest(
    user: { id?: string; role?: string } | null | undefined,
    req: Request,
  ) {
    if (!user?.id) return;
    if (user.role !== 'user') {
      await this.touch(user.id);
      return;
    }

    const method = (req.method ?? 'GET').toUpperCase();
    const rawUrl = req.originalUrl || req.url || req.path || '/';
    const path = rawUrl.split('?')[0];

    const matched = matchLearningScope(method, path);

    if (matched) {
      const courseId: string | null = null;
      const label: string | null = null;

      try {
        const resolution = await matched.rule.resolve(
          matched.ids,
          req,
          this.scopeContext(),
        );
        if (!resolution) {
          await this.touch(user.id);
          return;
        }
        await this.updateActivity(
          user.id,
          resolution.courseId,
          resolution.label,
        );
      } catch {
        // Gagal resolve scope !== crash request.
      }

      if (courseId) {
        await this.updateActivity(user.id, courseId, label);
        return;
      }
      return;
    }

    // Jika tidak cocok dengan learning scope:
    // Hanya reset courseId jika student membuka halaman non-learning utama secara eksplisit
    // (misal: /dashboard, /users/profile tanpa tab belajar, /logout, dll.)
    const tab = ((req.query?.tab as string) || '').toLowerCase();
    const isLearningProfile =
      /^\/users\/profile/i.test(path) &&
      [
        'uiux',
        'presentation',
        'assignment',
        'quiz',
        'logbook',
        'group-class',
        'quiz-start',
      ].includes(tab);

    const isExplicitExit =
      !isLearningProfile &&
      /^\/(dashboard|users\/profile|portfolios|payments|history|alumni|login|register)(\/|$)/i.test(
        path,
      );

    if (isExplicitExit) {
      await this.updateActivity(user.id, null, null);
    } else {
      // Background request atau aset atau sub-halaman lain tidak boleh menghapus status belajar
      await this.touch(user.id);
    }
  }

  private async updateActivity(
    userId: string,
    courseId: string | null,
    label: string | null,
  ) {
    const now = new Date();
    const activity = await this.activityRepository.findOne({
      where: { userId },
    });

    if (!activity) {
      await this.activityRepository.save(
        this.activityRepository.create({
          userId,
          currentCourseId: courseId,
          activityLabel: label,
          loginAt: now,
          lastSeenAt: now,
        }),
      );
      this.events.emit(EVENT_LEARNING_UPDATED);
      return;
    }

    const changed =
      (activity.currentCourseId ?? null) !== courseId ||
      (activity.activityLabel ?? null) !== label;

    const lastTouch = this.touchThrottleMap.get(userId) || 0;
    const isThrottleExpired =
      now.getTime() - lastTouch >= UserActivityService.TOUCH_INTERVAL_MS;

    // Jika scope/label tidak berubah dan masih dalam jendela throttle 60 detik, skip DB write
    if (!changed && !isThrottleExpired) {
      return;
    }

    this.touchThrottleMap.set(userId, now.getTime());
    activity.lastSeenAt = now;
    activity.currentCourseId = courseId;
    activity.activityLabel = label;
    await this.activityRepository.save(activity);

    if (changed) {
      this.events.emit(EVENT_LEARNING_UPDATED);
    }
  }

  private humanize(date: Date): string {
    const diff = Math.max(0, Date.now() - new Date(date).getTime());
    const sec = Math.floor(diff / 1000);
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hour = Math.floor(min / 60);
    if (hour < 24) return `${hour}h ago`;
    return `${Math.floor(hour / 24)}d ago`;
  }

  private async loadCourseNames(ids: string[]): Promise<Map<string, string>> {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (unique.length === 0) return new Map();
    const courses = await this.courseRepository.find({
      where: { id: In(unique) },
    });
    return new Map(courses.map((c) => [c.id, c.name]));
  }

  /** User online (role user, lastSeenAt segar) + course yang sedang dipelajari. */
  async getActiveParticipants(
    thresholdMinutes = 5,
    limit = 100,
  ): Promise<ActiveParticipant[]> {
    const threshold = new Date(Date.now() - thresholdMinutes * 60 * 1000);

    const activities = await this.activityRepository
      .createQueryBuilder('ua')
      .innerJoinAndSelect('ua.user', 'user')
      .where('user.role = :role', { role: 'user' })
      .andWhere('ua.lastSeenAt >= :threshold', { threshold })
      .orderBy('ua.lastSeenAt', 'DESC')
      .take(limit)
      .getMany();

    if (activities.length === 0) return [];

    const userIds = activities.map((a) => a.userId);
    const activeCourseIds = activities
      .map((a) => a.currentCourseId ?? '')
      .filter(Boolean);

    const [userCourses, courseNameById] = await Promise.all([
      this.userCourseRepository.find({
        where: { user: In(userIds) },
        relations: { course: true, user: true },
      }),
      this.loadCourseNames(activeCourseIds),
    ]);

    const enrolledByName = new Map<string, string>();
    for (const uc of userCourses) {
      const uid = uc.user?.id;
      if (uid && !enrolledByName.has(uid)) {
        enrolledByName.set(uid, uc.course?.name ?? '');
      }
    }

    return activities.map((a, index) => {
      const u = a.user;
      const username: string = u?.username ?? '';
      const palette = colorFor(index);
      const courseId: string = a.currentCourseId ?? '';
      const courseName: string =
        (courseId ? courseNameById.get(courseId) : '') ||
        enrolledByName.get(a.userId) ||
        '';
      return {
        id: a.userId,
        name: username,
        username,
        profile: u?.profile ?? null,
        email: u?.email ?? '',
        loginAt: a.loginAt,
        lastSeenAt: a.lastSeenAt,
        initials: username ? username.substring(0, 2).toUpperCase() : 'NA',
        program: courseName,
        courseId,
        courseName,
        activityLabel: a.activityLabel ?? '',
        isLearning: !!a.currentCourseId,
        lastSeenHuman: this.humanize(a.lastSeenAt),
        bgColor: palette.bg,
        textColor: palette.text,
      };
    });
  }

  /** User yang saat ini sedang belajar = role user, lastSeenAt segar, dan currentCourseId terisi. */
  async getCurrentlyLearning(
    thresholdMinutes = 5,
    limit = 100,
  ): Promise<LearningParticipant[]> {
    const threshold = new Date(Date.now() - thresholdMinutes * 60 * 1000);

    const activities = await this.activityRepository
      .createQueryBuilder('ua')
      .innerJoinAndSelect('ua.user', 'user')
      .where('user.role = :role', { role: 'user' })
      .andWhere('ua.currentCourseId IS NOT NULL')
      .andWhere('ua.lastSeenAt >= :threshold', { threshold })
      .orderBy('ua.lastSeenAt', 'DESC')
      .take(limit)
      .getMany();

    if (activities.length === 0) return [];

    const courseNameById = await this.loadCourseNames(
      activities.map((a) => a.currentCourseId ?? ''),
    );

    const userIds = activities.map((a) => a.userId);
    const courseIds = Array.from(
      new Set(
        activities
          .map((a) => a.currentCourseId)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    // Batch query untuk memeriksa absensi, tugas, dan kuis secara parallel
    interface AttRow {
      userId: string;
      courseId: string;
      status: string;
    }
    interface CourseCountRow {
      courseId: string;
      total: number | string;
    }
    interface UserCourseSubRow {
      userId: string;
      courseId: string;
      submitted: number | string;
    }
    interface QuizCompRow {
      userId: string;
      courseId: string;
      completed: number | string;
    }

    const [
      attendances,
      assignmentsTotal,
      assignmentsSubmitted,
      quizzesTotal,
      quizzesCompleted,
    ] = (await Promise.all([
      // 1. Data kehadiran user
      userIds.length > 0 && courseIds.length > 0
        ? this.activityRepository.manager.query(
            `
          SELECT a."userId", w."courseId", a.status
          FROM attendance a
          JOIN session s ON a."sessionId" = s.id
          JOIN weeks w ON s."weeksId" = w.id
          WHERE a."userId" IN (${userIds.map((_, i) => `$${i + 1}`).join(',')})
            AND w."courseId" IN (${courseIds.map((_, i) => `$${userIds.length + i + 1}`).join(',')})
        `,
            [...userIds, ...courseIds],
          )
        : Promise.resolve([]),

      // 2. Total tugas yang ada di course
      courseIds.length > 0
        ? this.activityRepository.manager.query(
            `
          SELECT w."courseId", COUNT(a.id)::int as total
          FROM assignments a
          JOIN session s ON a."sessionId" = s.id
          JOIN weeks w ON s."weeksId" = w.id
          WHERE w."courseId" IN (${courseIds.map((_, i) => `$${i + 1}`).join(',')})
          GROUP BY w."courseId"
        `,
            courseIds,
          )
        : Promise.resolve([]),

      // 3. Tugas yang sudah dikumpulkan user
      userIds.length > 0 && courseIds.length > 0
        ? this.activityRepository.manager.query(
            `
          SELECT at."userId", w."courseId", COUNT(DISTINCT at."taskId")::int as submitted
          FROM answer_task at
          JOIN assignments a ON at."taskId" = a.id
          JOIN session s ON a."sessionId" = s.id
          JOIN weeks w ON s."weeksId" = w.id
          WHERE at."userId" IN (${userIds.map((_, i) => `$${i + 1}`).join(',')})
            AND w."courseId" IN (${courseIds.map((_, i) => `$${userIds.length + i + 1}`).join(',')})
          GROUP BY at."userId", w."courseId"
        `,
            [...userIds, ...courseIds],
          )
        : Promise.resolve([]),

      // 4. Total quiz yang ada di course
      courseIds.length > 0
        ? this.activityRepository.manager.query(
            `
          SELECT w."courseId", COUNT(q.id)::int as total
          FROM quiz q
          JOIN weeks w ON q."weeksId" = w.id
          WHERE w."courseId" IN (${courseIds.map((_, i) => `$${i + 1}`).join(',')})
          GROUP BY w."courseId"
        `,
            courseIds,
          )
        : Promise.resolve([]),

      // 5. Quiz yang sudah diselesaikan user
      userIds.length > 0 && courseIds.length > 0
        ? this.activityRepository.manager.query(
            `
          SELECT sc."userId", w."courseId", COUNT(DISTINCT sc."quizId")::int as completed
          FROM scores sc
          JOIN quiz q ON sc."quizId" = q.id
          JOIN weeks w ON q."weeksId" = w.id
          WHERE sc."userId" IN (${userIds.map((_, i) => `$${i + 1}`).join(',')})
            AND w."courseId" IN (${courseIds.map((_, i) => `$${userIds.length + i + 1}`).join(',')})
          GROUP BY sc."userId", w."courseId"
        `,
            [...userIds, ...courseIds],
          )
        : Promise.resolve([]),
    ])) as [
      AttRow[],
      CourseCountRow[],
      UserCourseSubRow[],
      CourseCountRow[],
      QuizCompRow[],
    ];

    const attendanceMap = new Set<string>(
      attendances.map((a) => `${a.userId}:${a.courseId}`),
    );

    const assignTotalMap = new Map<string, number>(
      assignmentsTotal.map((r) => [r.courseId, Number(r.total) || 0]),
    );
    const assignSubMap = new Map<string, number>(
      assignmentsSubmitted.map((r) => [
        `${r.userId}:${r.courseId}`,
        Number(r.submitted) || 0,
      ]),
    );
    const quizTotalMap = new Map<string, number>(
      quizzesTotal.map((r) => [r.courseId, Number(r.total) || 0]),
    );
    const quizCompMap = new Map<string, number>(
      quizzesCompleted.map((r) => [
        `${r.userId}:${r.courseId}`,
        Number(r.completed) || 0,
      ]),
    );

    return activities.map((a, index) => {
      const u = a.user;
      const username = u?.username ?? '';
      const courseId = a.currentCourseId ?? '';
      const palette = colorFor(index);
      const userCourseKey = `${a.userId}:${courseId}`;

      // Status Absensi
      const hasAttended = attendanceMap.has(userCourseKey);
      const attendanceLabel = hasAttended ? 'Attended' : 'Not Attended';

      // Status Tugas / Assignment
      const totalAssign = assignTotalMap.get(courseId) ?? 0;
      const subAssign = assignSubMap.get(userCourseKey) ?? 0;
      let hasSubmittedAssignment = false;
      let assignmentLabel = 'No Assignment';
      if (totalAssign === 0) {
        hasSubmittedAssignment = true;
        assignmentLabel = 'No Assignments';
      } else if (subAssign >= totalAssign) {
        hasSubmittedAssignment = true;
        assignmentLabel = 'Assignment Done';
      } else {
        hasSubmittedAssignment = false;
        assignmentLabel = `Assignment (${subAssign}/${totalAssign})`;
      }

      // Status Quiz
      const totalQuiz = quizTotalMap.get(courseId) ?? 0;
      const compQuiz = quizCompMap.get(userCourseKey) ?? 0;
      let hasCompletedQuiz = false;
      let quizLabel = 'Quiz Pending';
      if (totalQuiz === 0) {
        hasCompletedQuiz = true;
        quizLabel = 'No Quizzes';
      } else if (compQuiz >= totalQuiz) {
        hasCompletedQuiz = true;
        quizLabel = 'Quiz Done';
      } else {
        hasCompletedQuiz = false;
        quizLabel = `Quiz (${compQuiz}/${totalQuiz})`;
      }

      return {
        userId: a.userId,
        name: username,
        initials: username ? username.substring(0, 2).toUpperCase() : 'NA',
        profile: u?.profile ?? null,
        email: u?.email ?? '',
        courseId,
        courseName: courseNameById.get(courseId) ?? '',
        activityLabel: a.activityLabel ?? '',
        lastSeenAt: a.lastSeenAt,
        lastSeenHuman: this.humanize(a.lastSeenAt),
        bgColor: palette.bg,
        textColor: palette.text,
        hasAttended,
        attendanceLabel,
        hasSubmittedAssignment,
        assignmentLabel,
        hasCompletedQuiz,
        quizLabel,
      };
    });
  }

  /** Memicu update real-time ke semua klien SSE yang sedang mendengarkan */
  notifyLearningUpdated() {
    this.events.emit(EVENT_LEARNING_UPDATED);
  }

  /** SSE stream: snapshot awal + push saat ada perubahan + heartbeat tiap 30 detik. */
  learningStream() {
    const snapshot = () => this.getActiveParticipants(5);

    const initial = from(snapshot());

    const updates = fromEvent(this.events, EVENT_LEARNING_UPDATED).pipe(
      debounceTime(2000),
      switchMap(() => snapshot()),
    );

    const heartbeat = interval(30000).pipe(switchMap(() => snapshot()));

    return merge(initial, updates, heartbeat).pipe(
      map((participants) => ({
        data: JSON.stringify({ participants }),
      })),
    );
  }

  /** SSE stream overview: summary + chart + activeUsers + learners — semua panel dashboard. */
  overviewStream() {
    const THRESHOLD = 5;

    const snapshot = async () => {
      const [summary, chart, activeUsers, learners, topCourses] =
        await Promise.all([
          this.getSummaryToday(),
          this.getWeeklyChart(),
          this.getActiveParticipants(THRESHOLD),
          this.getCurrentlyLearning(THRESHOLD),
          this.getTopCourses(),
        ]);
      return { summary, chart, activeUsers, learners, topCourses };
    };

    const initial = from(snapshot());
    const updates = fromEvent(this.events, EVENT_LEARNING_UPDATED).pipe(
      debounceTime(3000),
      switchMap(() => snapshot()),
    );
    const heartbeat = interval(30000).pipe(switchMap(() => snapshot()));

    return merge(initial, updates, heartbeat).pipe(
      map((data) => ({ data: JSON.stringify(data) })),
    );
  }

  async getWeeklyChart(): Promise<WeeklyStat[]> {
    await this.ensureDailyStats(new Date()).catch(() => undefined);
    const today = new Date();
    const start = startOfDay(subDays(today, 6));

    interface DayCountRow {
      day: string;
      count: number | string;
    }
    // Ambil data user login, active learning, dan mentor login per hari selama 7 hari terakhir
    const [loginRows, activeRows, mentorRows] = (await Promise.all([
      // 1. User login (role = 'user')
      this.activityRepository.manager.query(
        `
        SELECT TO_CHAR(login_day, 'YYYY-MM-DD') as day, COUNT(DISTINCT "userId")::int as count
        FROM (
          SELECT al."userId", al."eventAt" as login_day
          FROM activity_log al
          JOIN "user" u ON al."userId" = u.id
          WHERE u.role = 'user' AND al."eventType" = 'login' AND al."eventAt" >= $1
          UNION ALL
          SELECT ua."userId", ua."loginAt" as login_day
          FROM user_activity ua
          JOIN "user" u2 ON ua."userId" = u2.id
          WHERE u2.role = 'user' AND ua."loginAt" >= $1
        ) combined_logins
        GROUP BY TO_CHAR(login_day, 'YYYY-MM-DD')
      `,
        [start],
      ),
      // 2. User active learning
      this.activityRepository.manager.query(
        `
        SELECT TO_CHAR(activity_day, 'YYYY-MM-DD') as day, COUNT(DISTINCT "userId")::int as count
        FROM (
          SELECT a."userId", a."attendanceTime" as activity_day
          FROM attendance a
          WHERE a."attendanceTime" >= $1
          UNION ALL
          SELECT at."userId", at."createdAt" as activity_day
          FROM answer_task at
          WHERE at."createdAt" >= $1
          UNION ALL
          SELECT s."userId", s."createdAt" as activity_day
          FROM scores s
          WHERE s."createdAt" >= $1
          UNION ALL
          SELECT l."userId", l."createdAt" as activity_day
          FROM logbook l
          WHERE l."createdAt" >= $1
        ) combined_learning
        GROUP BY TO_CHAR(activity_day, 'YYYY-MM-DD')
      `,
        [start],
      ),
      // 3. Mentor login (role = 'admin')
      this.activityRepository.manager.query(
        `
        SELECT TO_CHAR(login_day, 'YYYY-MM-DD') as day, COUNT(DISTINCT "userId")::int as count
        FROM (
          SELECT al."userId", al."eventAt" as login_day
          FROM activity_log al
          JOIN "user" u ON al."userId" = u.id
          WHERE u.role = 'admin' AND al."eventType" = 'login' AND al."eventAt" >= $1
          UNION ALL
          SELECT ua."userId", ua."loginAt" as login_day
          FROM user_activity ua
          JOIN "user" u2 ON ua."userId" = u2.id
          WHERE u2.role = 'admin' AND ua."loginAt" >= $1
        ) combined_mentor_logins
        GROUP BY TO_CHAR(login_day, 'YYYY-MM-DD')
      `,
        [start],
      ),
    ])) as [DayCountRow[], DayCountRow[], DayCountRow[]];

    const loginMap = new Map<string, number>(
      loginRows.map((r) => [r.day, Number(r.count) || 0]),
    );
    const activeMap = new Map<string, number>(
      activeRows.map((r) => [r.day, Number(r.count) || 0]),
    );
    const mentorMap = new Map<string, number>(
      mentorRows.map((r) => [r.day, Number(r.count) || 0]),
    );
    const statMap = new Map<string, { learningCount: number }>(
      activeRows.map((r) => [r.day, { learningCount: Number(r.count) || 0 }]),
    );

    // Hari ini minimal memiliki nilai keaktifan sesuai user & mentor yang sedang aktif saat ini
    const todayKey = format(today, 'yyyy-MM-dd');
    const currentLearners = await this.getCurrentlyLearning(30);
    const currentActiveUsers = await this.getActiveParticipants(30);
    const currentActiveMentors = await this.countActiveMentors(30);

    activeMap.set(
      todayKey,
      Math.max(activeMap.get(todayKey) ?? 0, currentLearners.length),
    );
    loginMap.set(
      todayKey,
      Math.max(loginMap.get(todayKey) ?? 0, currentActiveUsers.length),
    );
    mentorMap.set(
      todayKey,
      Math.max(mentorMap.get(todayKey) ?? 0, currentActiveMentors),
    );

    const stats = Array.from({ length: 7 }, (_, i) => {
      const date = startOfDay(subDays(today, 6 - i));
      const key = format(date, 'yyyy-MM-dd');
      return {
        key,
        label: DAY_LABELS[date.getDay()],
        login: loginMap.get(key) ?? 0,
        active: activeMap.get(key) ?? 0,
        mentor: mentorMap.get(key) ?? 0,
        learning: statMap.get(key)?.learningCount ?? 0,
      };
    });

    const max = Math.max(
      ...stats.map((s) => Math.max(s.login, s.active, s.mentor, s.learning)),
      1,
    );
    const CHART_BAR_MAX_HEIGHT = 200;
    return stats.map((s) => ({
      ...s,
      max,
      loginH: Math.round((s.login / max) * CHART_BAR_MAX_HEIGHT),
      activeH: Math.round((s.active / max) * CHART_BAR_MAX_HEIGHT),
      mentorH: Math.round((s.mentor / max) * CHART_BAR_MAX_HEIGHT),
      learningH: Math.round((s.learning / max) * CHART_BAR_MAX_HEIGHT),
    }));
  }

  /**
   * Mengambil data akumulasi untuk dashboard super admin:
   * 1. Jumlah user dengan role 'user' yang terdaftar di LMS
   * 2. Jumlah user unik yang sudah pernah mendaftar program (baik di user_courses maupun registrations)
   * 3. Jumlah seluruh portofolio
   * 4. Jumlah akun admin dan super admin
   */
  async getPlatformMetrics() {
    try {
      const countEnrolledUsers = async () => {
        const rows: unknown = await this.userCourseRepository.query(
          `
          SELECT COUNT(DISTINCT user_id)::int as count FROM (
            SELECT "userId" as user_id FROM user_courses WHERE "userId" IS NOT NULL
            UNION
            SELECT "userId" as user_id FROM registrations WHERE "userId" IS NOT NULL
          ) t
        `,
        );
        const row: unknown = Array.isArray(rows) ? rows[0] : undefined;
        if (
          typeof row !== 'object' ||
          row === null ||
          !('count' in row) ||
          row.count === undefined
        ) {
          throw new TypeError('Expected enrolled user count query result');
        }
        return Number(row.count);
      };

      const [
        totalRegisteredUsers,
        totalEnrolledUsers,
        totalPortfolios,
        totalAdmins,
        totalSuperAdmins,
      ] = await Promise.all([
        this.userRepository.count({
          where: { role: 'user' },
        }),
        countEnrolledUsers(),
        this.portfolioRepository.count(),
        this.userRepository.count({
          where: { role: 'admin' },
        }),
        this.userRepository.count({
          where: { role: 'super_admin' },
        }),
      ]);

      return {
        totalRegisteredUsers,
        totalEnrolledUsers,
        totalPortfolios,
        totalAdmins,
        totalSuperAdmins,
      };
    } catch {
      return {
        totalRegisteredUsers: 0,
        totalEnrolledUsers: 0,
        totalPortfolios: 0,
        totalAdmins: 0,
        totalSuperAdmins: 0,
      };
    }
  }

  /**
   * Mengambil enam program dengan peserta terbanyak di setiap kategori.
   */
  async getTopCourses(limit = 6): Promise<TopCourseItem[]> {
    try {
      const raw: Array<{
        id: string;
        name: string;
        categoryId: string | null;
        categoryName: string | null;
        userCount: string | number;
        quota: string | number | null;
        categoryMax: string | number;
        rank: string | number;
      }> = await this.courseRepository.query(
        `
        WITH course_enrollments AS (
          SELECT
            c.id,
            c.name,
            c.quota,
            cat.id AS "categoryId",
            cat.name AS "categoryName",
            COUNT(DISTINCT enrollments.user_id)::int AS "userCount"
          FROM course c
          LEFT JOIN (
            SELECT "courseId", "userId" AS user_id FROM user_courses WHERE "userId" IS NOT NULL
            UNION
            SELECT "courseId", "userId" AS user_id FROM registrations WHERE "userId" IS NOT NULL
          ) enrollments ON enrollments."courseId" = c.id
          LEFT JOIN category cat ON cat.id = c."categoryId"
          GROUP BY c.id, c.name, c.quota, cat.id, cat.name
        ),
        ranked_courses AS (
          SELECT
            id,
            name,
            "categoryId",
            "categoryName",
            "userCount",
            quota,
            ROW_NUMBER() OVER (
              PARTITION BY "categoryId"
              ORDER BY "userCount" DESC, name ASC
            ) AS category_rank,
            MAX("userCount") OVER (
              PARTITION BY "categoryId"
            ) AS "categoryMax"
          FROM course_enrollments
        )
        SELECT
          id,
          name,
          "categoryId",
          "categoryName",
          "userCount",
          quota,
          "categoryMax",
          category_rank AS rank
        FROM ranked_courses
        WHERE category_rank <= $1
        ORDER BY "categoryName" ASC NULLS LAST, category_rank ASC
      `,
        [limit],
      );

      return raw.map((r) => {
        const userCount = Number(r.userCount) || 0;
        const categoryMax = Number(r.categoryMax) || 0;
        const percentage =
          categoryMax > 0 ? Math.round((userCount / categoryMax) * 100) : 0;
        return {
          id: r.id,
          name: r.name,
          categoryId: r.categoryId,
          categoryName: r.categoryName || 'Program LMS',
          userCount,
          quota: r.quota === null ? null : Number(r.quota),
          percentage: userCount > 0 ? Math.max(percentage, 6) : 0,
          rank: Number(r.rank) || 1,
        };
      });
    } catch {
      return [];
    }
  }

  async getSummaryToday() {
    const start = startOfDay(new Date());
    const THRESHOLD = 5;

    const [
      activeTodayRows,
      activeParticipantsCount,
      activeLearnersCount,
      activeMentorCount,
      platformMetrics,
    ] = await Promise.all([
      // 1. User login hari ini
      this.activityRepository
        .createQueryBuilder('ua')
        .innerJoin('ua.user', 'user')
        .select('COUNT(DISTINCT ua.userId)', 'count')
        .where('user.role = :role', { role: 'user' })
        .andWhere('ua.loginAt >= :start', { start })
        .getRawOne<{ count?: string | number }>(),

      // 2. Total user (role 'user') yang sedang login
      this.countActiveParticipants(THRESHOLD),

      // 3. User yang sedang akses halaman untuk belajar
      this.countCurrentlyLearning(THRESHOLD),

      // 4. Mentor (role 'admin') yang sedang login
      this.countActiveMentors(THRESHOLD),

      // 5. Metrik platform (user terdaftar, user pernah daftar program, total portfolio)
      this.getPlatformMetrics(),
    ]);

    const totalUserLogin = activeParticipantsCount;
    const activeUserLearn = activeLearnersCount;
    const totalMentorLogin = activeMentorCount;
    const activeToday = Number(activeTodayRows?.count ?? 0);

    return {
      activeToday,
      onlineNow: totalUserLogin,
      activeMentors: totalMentorLogin,
      totalUserLogin,
      activeUserLearn,
      totalMentorLogin,
      totalRegisteredUsers: platformMetrics.totalRegisteredUsers,
      totalEnrolledUsers: platformMetrics.totalEnrolledUsers,
      totalPortfolios: platformMetrics.totalPortfolios,
      totalAdmins: platformMetrics.totalAdmins,
      totalSuperAdmins: platformMetrics.totalSuperAdmins,
    };
  }

  /** Mentor aktif (role admin) yang login & session belum expired. */
  async countActiveMentors(thresholdMinutes = 5): Promise<number> {
    const threshold = new Date(Date.now() - thresholdMinutes * 60 * 1000);
    return this.activityRepository
      .createQueryBuilder('ua')
      .innerJoin('ua.user', 'user')
      .where('user.role = :role', { role: 'admin' })
      .andWhere('ua.lastSeenAt >= :threshold', { threshold })
      .getCount();
  }

  /** Peserta (role user) yang sedang login & session belum expired. */
  async countActiveParticipants(thresholdMinutes = 5): Promise<number> {
    const threshold = new Date(Date.now() - thresholdMinutes * 60 * 1000);
    return this.activityRepository
      .createQueryBuilder('ua')
      .innerJoin('ua.user', 'user')
      .where('user.role = :role', { role: 'user' })
      .andWhere('ua.lastSeenAt >= :threshold', { threshold })
      .getCount();
  }

  /** User role 'user' yang sedang belajar (currentCourseId terisi) & lastSeenAt segar. */
  async countCurrentlyLearning(thresholdMinutes = 5): Promise<number> {
    const threshold = new Date(Date.now() - thresholdMinutes * 60 * 1000);
    return this.activityRepository
      .createQueryBuilder('ua')
      .innerJoin('ua.user', 'user')
      .where('user.role = :role', { role: 'user' })
      .andWhere('ua.currentCourseId IS NOT NULL')
      .andWhere('ua.lastSeenAt >= :threshold', { threshold })
      .getCount();
  }

  /** Program aktif = masih berjalan (approved + periode berlangsung) & belum dituntaskan seluruh pesertanya. */
  async countActivePrograms(): Promise<number> {
    const today = startOfDay(new Date());
    const row = await this.courseRepository
      .createQueryBuilder('course')
      .innerJoin('course.userCourses', 'uc')
      .select('COUNT(DISTINCT course.id)', 'count')
      .where('course.process = :process', { process: 'approved' })
      .andWhere('(course.startDate IS NULL OR course.startDate <= :today)', {
        today,
      })
      .andWhere('(course.startEnd IS NULL OR course.startEnd >= :today)')
      .andWhere('uc.progress = :progress', { progress: false })
      .getRawOne<{ count?: string | number }>();
    return Number(row?.count ?? 0);
  }

  private async countLoginEvents(day: Date): Promise<number> {
    const start = startOfDay(day);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
    const row = await this.activityLogRepository
      .createQueryBuilder('al')
      .innerJoin('al.user', 'user')
      .select('COUNT(DISTINCT al.userId)', 'count')
      .where('al.eventType = :type', { type: 'login' })
      .andWhere('al.eventAt >= :start', { start })
      .andWhere('al.eventAt <= :end', { end })
      .andWhere('user.role = :role', { role: 'user' })
      .getRawOne<{ count?: string | number }>();
    return Number(row?.count ?? 0);
  }

  /**
   * Upsert baris daily_statistics utk tanggal tertentu.
   * - loginCount selalu dihitung ulang dari activity_log (akurat utk hari lalu).
   * - learning/participant/mentor hanya ditulis ulang utk hari ini (real-time snapshot).
   */
  async ensureDailyStats(day: Date = new Date()): Promise<DailyStatistics> {
    await this.purgeExpired(120).catch(() => undefined);
    const key = format(day, 'yyyy-MM-dd');
    const isToday = format(new Date(), 'yyyy-MM-dd') === key;

    const row = await this.dailyStatsRepository.findOne({
      where: { statDate: key },
    });

    const loginCount = await this.countLoginEvents(day);
    const data: Partial<DailyStatistics> = {
      loginCount: Math.max(row?.loginCount ?? 0, loginCount),
    };

    if (isToday) {
      const [learningCount, participantsCount, mentorCount, programCount] =
        await Promise.all([
          this.countCurrentlyLearning(5),
          this.countActiveParticipants(5),
          this.countActiveMentors(5),
          this.countActivePrograms(),
        ]);
      data.learningCount = Math.max(row?.learningCount ?? 0, learningCount);
      data.participantsActiveCount = Math.max(
        row?.participantsActiveCount ?? 0,
        participantsCount,
      );
      data.mentorActiveCount = Math.max(
        row?.mentorActiveCount ?? 0,
        mentorCount,
      );
      data.programActiveCount = programCount;
    }

    if (row) {
      Object.assign(row, data);
      return this.dailyStatsRepository.save(row);
    }

    const created = this.dailyStatsRepository.create({
      statDate: key,
      ...data,
    } as DailyStatistics);
    return this.dailyStatsRepository.save(created);
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async snapshotTodayStats() {
    await this.ensureDailyStats(new Date()).catch(() => undefined);
  }

  @Cron('0 5 0 * * *')
  async finalizeYesterdayStats() {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await this.ensureDailyStats(yesterday).catch(() => undefined);
  }
}
