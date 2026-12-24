import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AnswerTask } from 'src/entities/answer_task.entity';
import { Attendance } from 'src/entities/attendance.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Score } from 'src/entities/score.entity';
import { Session } from 'src/entities/session.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { Repository } from 'typeorm';

/**
 * Efek samping status logbook terhadap progres belajar peserta:
 * kehadiran, `SessionProgress`, pembukaan sesi berikutnya / kuis minggu,
 * serta aturan apakah logbook masih boleh dihapus.
 */
@Injectable()
export class LogbookProgressService {
  constructor(
    @InjectRepository(Logbook)
    private readonly logBookRepository: Repository<Logbook>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    @InjectRepository(SessionProgress)
    private readonly sessionProgressRepository: Repository<SessionProgress>,
    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,
    @InjectRepository(QuizProgress)
    private readonly progresQuizRepository: Repository<QuizProgress>,
    @InjectRepository(Attendance)
    private readonly attendanceRepository: Repository<Attendance>,
    @InjectRepository(AnswerTask)
    private readonly answerTaskRepository: Repository<AnswerTask>,
    @InjectRepository(Score)
    private readonly scoreRepository: Repository<Score>,
  ) {}

  async applyLogbookApproved(userId: string, sessionId: string): Promise<void> {
    const existingProgress = await this.sessionProgressRepository.findOne({
      where: {
        user: { id: userId },
        session: { id: sessionId },
      },
      relations: ['session', 'session.weeks'],
    });

    if (existingProgress) {
      await this.sessionProgressRepository.update(existingProgress.id, {
        logbook: true,
        isAttended: true,
      });
    } else {
      await this.sessionProgressRepository.save({
        user: { id: userId },
        session: { id: sessionId },
        logbook: true,
        isAttended: true,
      });
    }

    const existingAttendance = await this.attendanceRepository.findOne({
      where: {
        user: { id: userId },
        session: { id: sessionId },
      },
    });
    if (!existingAttendance) {
      await this.attendanceRepository.save(
        this.attendanceRepository.create({
          user: { id: userId },
          session: { id: sessionId },
          status: 'present',
          attendanceTime: new Date(),
          notes: 'Hadir (diverifikasi admin melalui logbook)',
        }),
      );
    }

    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
      relations: ['weeks', 'weeks.course'],
    });
    if (!session) return;

    if (session.isFinal) {
      const quiz = await this.quizRepository.findOne({
        where: {
          weeks: { id: session.weeks.id },
        },
      });
      if (!quiz) return;

      const existingQuizProgress = await this.progresQuizRepository.findOne({
        where: {
          quiz: { id: quiz.id },
          user: { id: userId },
        },
      });
      await this.progresQuizRepository.save({
        ...(existingQuizProgress ? { id: existingQuizProgress.id } : {}),
        quiz: { id: quiz.id },
        user: { id: userId },
        process: true,
      });
      return;
    }

    const nextSession = await this.sessionRepository.findOne({
      where: {
        sessionOrder: session.sessionOrder + 1,
        weeks: { id: session.weeks.id },
      },
    });
    if (!nextSession) return;

    const existingSessionProgress =
      await this.sessionProgressRepository.findOne({
        where: {
          user: { id: userId },
          session: { id: nextSession.id },
        },
      });
    if (existingSessionProgress) {
      await this.sessionProgressRepository.save({
        id: existingSessionProgress.id,
        session: { id: nextSession.id },
        user: { id: userId },
        isAttended: true,
        logbook: existingSessionProgress.logbook ?? false,
      });
    } else {
      await this.sessionProgressRepository.save({
        session: { id: nextSession.id },
        user: { id: userId },
        isAttended: true,
        logbook: false,
      });
    }
  }

  async revertLogbookApproved(
    userId: string,
    sessionId: string,
  ): Promise<void> {
    const currentProgress = await this.sessionProgressRepository.findOne({
      where: {
        user: { id: userId },
        session: { id: sessionId },
      },
    });

    if (currentProgress) {
      await this.sessionProgressRepository.update(currentProgress.id, {
        logbook: false,
      });
    }

    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
      relations: ['weeks', 'weeks.course'],
    });
    if (!session) return;

    if (session.isFinal) {
      const quiz = await this.quizRepository.findOne({
        where: {
          weeks: { id: session.weeks.id },
        },
      });
      if (quiz) {
        await this.progresQuizRepository.delete({
          quiz: { id: quiz.id },
          user: { id: userId },
        });
      }
      return;
    }

    const nextSession = await this.sessionRepository.findOne({
      where: {
        sessionOrder: session.sessionOrder + 1,
        weeks: { id: session.weeks.id },
      },
    });
    if (!nextSession) return;

    const nextSessionProgress = await this.sessionProgressRepository.findOne({
      where: {
        user: { id: userId },
        session: { id: nextSession.id },
      },
    });
    if (nextSessionProgress) {
      await this.sessionProgressRepository.remove(nextSessionProgress);
    }
  }

  /** Logbook ditolak tanpa pernah disetujui: tandai `logbook: false`. */
  async markLogbookRejected(userId: string, sessionId: string): Promise<void> {
    const existingProgress = await this.sessionProgressRepository.findOne({
      where: {
        user: { id: userId },
        session: { id: sessionId },
      },
    });

    if (existingProgress) {
      await this.sessionProgressRepository.update(existingProgress.id, {
        logbook: false,
      });
    } else {
      await this.sessionProgressRepository.save({
        user: { id: userId },
        session: { id: sessionId },
        logbook: false,
      });
    }
  }

  async canDeleteLogbook(logbook: Logbook): Promise<boolean> {
    let session = logbook?.session;
    const user = logbook?.user;

    if (!session?.weeks?.course && session?.id) {
      session =
        (await this.sessionRepository.findOne({
          where: { id: session.id },
          relations: ['weeks', 'weeks.course'],
        })) ?? session;
    }

    if (!session?.weeks?.course || !user?.id) {
      return true;
    }

    const courseId = session.weeks.course.id;
    const currentWeekNumber = session.weeks.weekNumber;
    const currentOrder = session.sessionOrder;
    const userId = user.id;

    // If current session is final, check if user has attempted/completed quiz in this week
    if (session.isFinal && session.weeks?.id) {
      const hasScore = await this.scoreRepository
        .createQueryBuilder('sc')
        .innerJoin('sc.quiz', 'q')
        .innerJoin('q.weeks', 'w')
        .innerJoin('sc.user', 'u')
        .where('w.id = :weekId', { weekId: session.weeks.id })
        .andWhere('u.id = :userId', { userId })
        .getCount();

      if (hasScore > 0) return false;
    }

    const subsequentSessions = await this.sessionRepository
      .createQueryBuilder('s')
      .innerJoin('s.weeks', 'w')
      .innerJoin('w.course', 'c')
      .where('c.id = :courseId', { courseId })
      .andWhere(
        '((w.weekNumber = :currentWeekNumber AND s.sessionOrder > :currentOrder) OR (w.weekNumber > :currentWeekNumber))',
        { currentWeekNumber, currentOrder },
      )
      .select(['s.id'])
      .getMany();

    if (subsequentSessions.length === 0) {
      return true;
    }

    const subsequentSessionIds = subsequentSessions.map((s) => s.id);

    // Ketiga hitungan independen: jalankan paralel, logbook dapat dihapus
    // hanya bila tidak ada aktivitas sama sekali di sesi-sesi berikutnya.
    const [hasAttendance, hasLogbook, hasAnswerTask] = await Promise.all([
      this.attendanceRepository
        .createQueryBuilder('a')
        .innerJoin('a.session', 's')
        .innerJoin('a.user', 'u')
        .where('s.id IN (:...subsequentSessionIds)', { subsequentSessionIds })
        .andWhere('u.id = :userId', { userId })
        .getCount(),
      this.logBookRepository
        .createQueryBuilder('lb')
        .innerJoin('lb.session', 's')
        .innerJoin('lb.user', 'u')
        .where('s.id IN (:...subsequentSessionIds)', { subsequentSessionIds })
        .andWhere('u.id = :userId', { userId })
        .getCount(),
      this.answerTaskRepository
        .createQueryBuilder('at')
        .innerJoin('at.task', 'asg')
        .innerJoin('asg.session', 's')
        .innerJoin('at.user', 'u')
        .where('s.id IN (:...subsequentSessionIds)', {
          subsequentSessionIds,
        })
        .andWhere('u.id = :userId', { userId })
        .getCount(),
    ]);

    return hasAttendance === 0 && hasLogbook === 0 && hasAnswerTask === 0;
  }
}
