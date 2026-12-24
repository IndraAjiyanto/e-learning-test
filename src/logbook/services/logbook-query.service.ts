import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { capabilitiesForCourse } from 'src/courses/program-type';
import { Attendance } from 'src/entities/attendance.entity';
import { Course } from 'src/entities/course.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { MentorLogbook } from 'src/entities/mentor_logbook.entity';
import { Session } from 'src/entities/session.entity';
import { User } from 'src/entities/user.entity';
import { Repository } from 'typeorm';
import { isLogbookEnabledForSession } from '../mappers/logbook.mapper';

const LOGBOOK_DETAIL_RELATIONS = [
  'user',
  'user.biodata',
  'session',
  'session.weeks',
  'session.weeks.course',
];

@Injectable()
export class LogbookQueryService {
  constructor(
    @InjectRepository(Logbook)
    private readonly logBookRepository: Repository<Logbook>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(MentorLogbook)
    private readonly mentorLogbookRepository: Repository<MentorLogbook>,
    @InjectRepository(Attendance)
    private readonly attendanceRepository: Repository<Attendance>,
  ) {}

  async findByUser(userId: string): Promise<Logbook[]> {
    return await this.logBookRepository.find({
      where: { user: { id: userId } },
      relations: ['user'],
    });
  }

  async findLogBook(userId: string, courseId: string): Promise<Logbook[]> {
    return await this.logBookRepository.find({
      where: {
        user: { id: userId },
        session: { weeks: { course: { id: courseId } } },
      },
      relations: LOGBOOK_DETAIL_RELATIONS,
    });
  }

  async findCourseByUser(userId: string): Promise<Course[]> {
    return await this.courseRepository.find({
      where: { userCourses: { user: { id: userId } } },
      relations: ['userCourses', 'userCourses.user', 'weeks'],
    });
  }

  async findAllCourses(): Promise<Course[]> {
    return await this.courseRepository.find({
      order: { createdAt: 'DESC' },
    });
  }

  async findAll(): Promise<Logbook[]> {
    return await this.logBookRepository.find({
      relations: LOGBOOK_DETAIL_RELATIONS,
    });
  }

  async findMentorLogbook(): Promise<MentorLogbook[]> {
    return await this.mentorLogbookRepository.find({
      relations: ['user', 'session', 'session.weeks', 'session.weeks.course'],
    });
  }

  /**
   * Peserta yang hadir di sesi tetapi belum memiliki logbook (untuk dropdown
   * form create admin). Kedua query independen dijalankan paralel.
   */
  async findUsers(sessionId: string): Promise<User[]> {
    const [existingLogbooks, attendances] = await Promise.all([
      this.logBookRepository.find({
        where: { session: { id: sessionId } },
        relations: ['user'],
      }),
      this.attendanceRepository.find({
        where: { session: { id: sessionId } },
        relations: ['user', 'user.biodata'],
      }),
    ]);

    const userIdsWithLogbook = new Set(
      existingLogbooks.map((lb) => lb.user?.id).filter(Boolean),
    );

    const uniqueUsersMap = new Map<string, User>();
    for (const att of attendances) {
      const u = att.user;
      if (u && !userIdsWithLogbook.has(u.id) && !uniqueUsersMap.has(u.id)) {
        uniqueUsersMap.set(u.id, u);
      }
    }

    return Array.from(uniqueUsersMap.values());
  }

  /** Sesi beserta `weeks.course`, atau `null` bila tidak ditemukan. */
  async findSessionWithCourse(sessionId: string): Promise<Session | null> {
    return await this.sessionRepository.findOne({
      where: { id: sessionId },
      relations: ['weeks', 'weeks.course'],
    });
  }

  async findSession(sessionId: string): Promise<Session> {
    const session = await this.findSessionWithCourse(sessionId);
    if (!session) {
      throw new NotFoundException('Session not found');
    }
    return session;
  }

  async findOne(logbookId: string): Promise<Logbook> {
    const logbooks = await this.logBookRepository.findOne({
      where: { id: logbookId },
      relations: [
        'session',
        'session.weeks',
        'session.weeks.course',
        'user',
        'user.biodata',
      ],
    });
    if (!logbooks) {
      throw new NotFoundException('log book not found');
    }
    return logbooks;
  }

  /**
   * Apakah program yang menaungi sebuah sesi memang memakai logbook.
   *
   * Dipakai rute logbook student sebagai penjaga: pada program SPL yang
   * logbooknya dimatikan, antarmukanya memang sudah tidak menampilkan tombol
   * apa pun, tetapi URL-nya masih bisa diketik langsung atau tersimpan di
   * riwayat peramban. Tanpa penjaga ini, logbook masih bisa dibuat untuk
   * program yang seharusnya tidak punya logbook sama sekali.
   */
  async logbookEnabledForSession(sessionId: string): Promise<boolean> {
    const session = await this.findSessionWithCourse(sessionId);
    return isLogbookEnabledForSession(session);
  }

  async logbookEnabledForCourse(courseId: string): Promise<boolean> {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });
    return capabilitiesForCourse(course).logbookEnabled;
  }

  async findCapstoneProjects(kategoriId?: string): Promise<Logbook[]> {
    const query = this.logBookRepository
      .createQueryBuilder('logbook')
      .where('logbook.documentation IS NOT NULL')
      .andWhere('logbook.documentation != :empty', { empty: '' })
      .orderBy('logbook.createdAt', 'DESC');

    // Join necessary relations to filter by kategoriId
    query
      .leftJoin('logbook.pertemuan', 'pertemuan')
      .leftJoin('pertemuan.minggu', 'minggu')
      .leftJoin('minggu.kelas', 'kelas');

    if (kategoriId) {
      query.andWhere('kelas.id = :kategoriId', {
        kategoriId,
      });
    }

    return query.getMany();
  }
}
