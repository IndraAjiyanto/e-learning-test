import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateCoursesDto } from './dto/create-courses.dto';
import { UpdateCoursesDto } from './dto/update-courses.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Course } from 'src/entities/course.entity';
import { isValidHttpUrl, isMapsLocationUrl } from 'src/common/utils/url.util';
import { In, IsNull, Not, Repository } from 'typeorm';
import { User } from 'src/entities/user.entity';
import { Session } from 'src/entities/session.entity';
import { Category } from 'src/entities/category.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { capabilitiesFor } from './program-type';
import {
  CourseStatus,
  COURSE_STATUSES,
} from 'src/entities/types/course-status';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { Payment } from 'src/entities/payment.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { Mentors } from 'src/entities/mentor.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Attendance } from 'src/entities/attendance.entity';
import { Assignment } from 'src/entities/assignment.entity';
import { AnswerTask } from 'src/entities/answer_task.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Score } from 'src/entities/score.entity';
import { Technology } from 'src/entities/technology.entity';
import { Mentorings } from 'src/entities/mentoring.entity';
import { Registration } from 'src/entities/registration.entity';
import { MentorLogbook } from 'src/entities/mentor_logbook.entity';
import { CourseQuestions } from 'src/entities/course_question.entity';
import { ProgramBenefits } from 'src/entities/course_benefit.entity';
import { Participants } from 'src/entities/participants.entity';
import { CourseFlow } from 'src/entities/course_flow.entity';
import { Alumni } from 'src/entities/alumni.entity';
import { Installment } from 'src/entities/installment.entity';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Portofolios } from 'src/entities/portofolios.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { FinalAssignment } from 'src/entities/final_assignment.entity';
import { PortfolioGuide } from 'src/entities/portfolio-guide.entity';
import { dateHelpers } from 'src/common/helpers/date.helpers';

@Injectable()
export class CoursesService {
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
    @InjectRepository(Weeks)
    private readonly weeksRepository: Repository<Weeks>,
    @InjectRepository(WeekProgress)
    private readonly weekProgressRepository: Repository<WeekProgress>,
    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,
    @InjectRepository(SessionProgress)
    private readonly sessionProgressRepository: Repository<SessionProgress>,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,
    @InjectRepository(Mentors)
    private readonly mentorRepository: Repository<Mentors>,
    @InjectRepository(Logbook)
    private readonly logbookRepository: Repository<Logbook>,
    @InjectRepository(MentorLogbook)
    private readonly mentorLogbookRepository: Repository<MentorLogbook>,
    @InjectRepository(Technology)
    private readonly technologiesRepository: Repository<Technology>,
    @InjectRepository(Mentorings)
    private readonly mentoringRepository: Repository<Mentorings>,
    @InjectRepository(Registration)
    private readonly registrationRepository: Repository<Registration>,
    @InjectRepository(CourseQuestions)
    private readonly courseQuestionRepository: Repository<CourseQuestions>,
    @InjectRepository(ProgramBenefits)
    private readonly programBenefitRepository: Repository<ProgramBenefits>,
    @InjectRepository(Participants)
    private readonly participantsRepository: Repository<Participants>,
    @InjectRepository(CourseFlow)
    private readonly courseFlowRepository: Repository<CourseFlow>,
    @InjectRepository(Alumni)
    private readonly alumniRepository: Repository<Alumni>,
    @InjectRepository(Installment)
    private readonly installmentsRepository: Repository<Installment>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    @InjectRepository(Portofolios)
    private readonly portfolioRepository: Repository<Portofolios>,
    @InjectRepository(Syllabus)
    private readonly syllabusRepository: Repository<Syllabus>,
    @InjectRepository(FinalAssignment)
    private readonly finalAssignmentRepository: Repository<FinalAssignment>,
  ) {}

  async findOneCategory(categoryId: string) {
    const category = await this.categoryRepository.findOne({
      where: { id: categoryId },
    });
    if (!category) {
      throw new NotFoundException('category not Found');
    }
    return category;
  }

  async findNo(courseId: string) {
    const installment = await this.findCourseInstallments(courseId);
    const usedNumbers = installment.map((i) => Number(i.month));

    const availableNumbers = [3].filter((n) => !usedNumbers.includes(n));
    return availableNumbers;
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
      category: category,
      courseType: courseType ?? undefined,
      technologies: technologies,
    });
    const saved = await this.courseRepository.save(course);
    return saved;
  }

  /**
   * Program non-bootcamp memakai silabus datar, dan silabus ITU ADALAH Session
   * (lihat docs/program-type-plan.md bagian 3.3, opsi A). Session tetap butuh
   * induk `Weeks`, jadi program seperti ini diberi TEPAT SATU baris weeks yang
   * tidak pernah ditampilkan - wadah urutan, bukan minggu.
   *
   * Tanpa ini admin tidak punya tempat untuk menaruh silabus sama sekali:
   * layar admin menambahkan sesi ke sebuah minggu, dan program non-bootcamp
   * tidak pernah membuat minggu.
   *
   * Idempoten: dipanggil ulang tidak membuat wadah kedua.
   */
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
      course: course,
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
      course: course,
      user: user,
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

    // Remove mentorings for users no longer in uniqueUserIds
    const toRemove = currentMentorings.filter(
      (m) => !m.user || !uniqueUserIds.includes(m.user.id),
    );
    if (toRemove.length > 0) {
      await this.mentoringRepository.remove(toRemove);
    }

    // Identify user IDs to add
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

    if (course.checkPaid === true) {
      const [daftarCount, gabungCount] = await Promise.all([
        this.paymentRepository.count({
          where: { course: { id: courseId }, process: 'process' },
        }),
        this.userCourseRepository.count({
          where: { course: { id: courseId } },
        }),
      ]);
      const totalUsers = daftarCount + gabungCount;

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
        user: user,
        course: course,
      });

      await this.userCourseRepository.save(userCourses);

      if (course.weeks.length > 0) {
        const weeks = await this.weeksRepository.findOne({
          where: { course: { id: courseId }, weekNumber: 1 },
          relations: ['session'],
        });
        const lastWeek = await this.weeksRepository.findOne({
          where: { course: { id: courseId }, isFinal: true },
        });
        if (weeks) {
          const existingProgresMinggu =
            await this.weekProgressRepository.findOne({
              where: { week: { id: weeks.id }, user: { id: userId } },
            });
          if (existingProgresMinggu) {
            await this.weekProgressRepository.save({
              id: existingProgresMinggu.id,
              week: weeks,
              user: user,
              process: true,
              quiz: false,
            });
          } else {
            await this.weekProgressRepository.save({
              week: weeks,
              user: user,
              process: true,
              quiz: false,
            });
          }

          const session = await this.sessionRepository.findOne({
            where: { weeks: { id: weeks.id }, sessionOrder: 1 },
            relations: [],
          });
          if (session) {
            const existingSessionProgress =
              await this.sessionProgressRepository.findOne({
                where: {
                  session: { id: session.id },
                  user: { id: userId },
                },
              });
            if (existingSessionProgress) {
              await this.sessionProgressRepository.save({
                id: existingSessionProgress.id,
                session: session,
                user: user,
                isAttended: true,
                logbook: false,
              });
            } else {
              await this.sessionProgressRepository.save({
                session: session,
                user: user,
                isAttended: true,
                logbook: false,
              });
            }
          }
        } else if (lastWeek) {
          const lastWeekProgress = await this.weekProgressRepository.findOne({
            where: {
              week: { id: lastWeek.id },
              user: { id: userId },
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
    } else {
      const [daftarCount, gabungCount] = await Promise.all([
        this.registrationRepository.count({
          where: { course: { id: courseId }, process: 'process' },
        }),
        this.userCourseRepository.count({
          where: { course: { id: courseId } },
        }),
      ]);
      const totalUsers = daftarCount + gabungCount;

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
        user: user,
        course: course,
      });

      await this.userCourseRepository.save(userCourses);
      if (course.weeks.length > 0) {
        const weeks = await this.weeksRepository.findOne({
          where: { course: { id: courseId }, weekNumber: 1 },
          relations: ['session'],
        });
        const lastWeek = await this.weeksRepository.findOne({
          where: { course: { id: courseId }, isFinal: true },
        });
        if (weeks) {
          const existingProgresMinggu =
            await this.weekProgressRepository.findOne({
              where: { week: { id: weeks.id }, user: { id: userId } },
            });
          if (existingProgresMinggu) {
            await this.weekProgressRepository.save({
              id: existingProgresMinggu.id,
              week: weeks,
              user: user,
              process: true,
              quiz: false,
            });
          } else {
            await this.weekProgressRepository.save({
              week: weeks,
              user: user,
              process: true,
              quiz: false,
            });
          }

          const session = await this.sessionRepository.findOne({
            where: { weeks: { id: weeks.id }, sessionOrder: 1 },
            relations: [],
          });
          if (session) {
            const existingSessionProgress =
              await this.sessionProgressRepository.findOne({
                where: {
                  session: { id: session.id },
                  user: { id: userId },
                },
              });
            if (existingSessionProgress) {
              await this.sessionProgressRepository.save({
                id: existingSessionProgress.id,
                session: session,
                user: user,
                isAttended: true,
                logbook: false,
              });
            } else {
              await this.sessionProgressRepository.save({
                session: session,
                user: user,
                isAttended: true,
                logbook: false,
              });
            }
          }
        } else if (lastWeek) {
          const lastWeekProgress = await this.weekProgressRepository.findOne({
            where: {
              week: { id: lastWeek.id },
              user: { id: userId },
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
    }
  }

  async sumStudent(courseId: string) {
    const course = await this.courseRepository.findOne({
      select: ['id', 'checkPaid'],
      where: { id: courseId },
    });
    if (!course) return 0;

    if (course.checkPaid === true) {
      const [daftarCount, gabungCount] = await Promise.all([
        this.paymentRepository.count({
          where: { course: { id: courseId }, process: 'process' },
        }),
        this.userCourseRepository.count({
          where: { course: { id: courseId } },
        }),
      ]);
      return daftarCount + gabungCount;
    } else {
      const [daftarCount, gabungCount] = await Promise.all([
        this.registrationRepository.count({
          where: { course: { id: courseId }, process: 'process' },
        }),
        this.userCourseRepository.count({
          where: { course: { id: courseId } },
        }),
      ]);
      return daftarCount + gabungCount;
    }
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

  async findMyCourse(userId: string) {
    const user = await this.userRepository.findOneBy({ id: userId });
    if (!user) {
      throw new NotFoundException(`User not found`);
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

  async findMentoring() {
    return await this.userRepository.find({ where: { role: 'admin' } });
  }

  async findMentor(courseId: string) {
    return await this.mentorRepository.find({
      where: { course: { id: courseId } },
      relations: ['technologies'],
    });
  }

  async findCourseByMentoring(userId: string) {
    return await this.courseRepository.find({
      where: { mentorings: { user: { id: userId } } },
      relations: ['userCourses', 'category', 'courseType'],
    });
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
      .where('quiz.weeksId = :weeksId', { weeksId: weeksId })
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
        {
          userId,
        },
      )
      .leftJoinAndSelect('session.assignments', 'assignments')
      .leftJoinAndSelect(
        'assignments.taskAnswers',
        'taskAnswers',
        'taskAnswers.userId = :userId',
        { userId },
      )
      .where('session.weeksId = :weeksId', { weeksId: weeksId })
      .orderBy('session.sessionOrder', 'ASC')
      .getMany();
  }

  /**
   * Data untuk halaman detail sesi milik student.
   *
   * Mengembalikan sesi beserta seluruh isinya, saudara-saudaranya dalam minggu
   * yang sama (untuk navigasi dan perhitungan kunci), dan status buka-kunci.
   *
   * Status kunci DIHITUNG DI SINI, tidak lagi hanya di sisi klien. Sebelum ada
   * halaman ini, penguncian sesi hanya ada di `sessionUnlock.ts` yang berjalan
   * di browser; begitu sesi punya URL sendiri, aturan yang sama harus berlaku
   * di server, kalau tidak student bisa melompati kunci dengan menempel URL.
   * Aturannya disalin persis dari canOpenNextSession():
   *   sesi sebelumnya harus hadir DAN logbooknya disetujui.
   */
  async findSessionDetail(sessionId: string, userId: string) {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
      relations: ['weeks', 'weeks.course'],
    });
    if (!session?.weeks?.course) {
      throw new NotFoundException('Session not found');
    }
    const courseId = session.weeks.course.id;

    // Student hanya boleh melihat sesi dari program yang benar-benar diikutinya.
    const enrolment = await this.userCourseRepository.findOne({
      where: { user: { id: userId }, course: { id: courseId } },
    });
    if (!enrolment) {
      throw new NotFoundException('Session not found');
    }

    // Sesi satu minggu, lengkap dengan data milik user ini. Dipakai dua kali:
    // mencari sesi yang diminta, dan menghitung kuncinya dari sesi sebelumnya.
    const siblings = await this.findSession(session.weeks.id, userId);
    const index = siblings.findIndex((x) => x.id === sessionId);
    const current = index >= 0 ? siblings[index] : null;
    if (!current) {
      throw new NotFoundException('Session not found');
    }

    // PENTING soal penamaan: `session_progresses.isAttended` bukan berarti
    // student sudah mengisi absensi, melainkan sesinya sudah TERBUKA. Baris itu
    // ditulis saat pendaftaran (sesi pertama) dan saat logbook sesi sebelumnya
    // disetujui (logbook.service.ts). Kehadiran sungguhan ada di tabel
    // `attendance`. Panel Start Learning memakai arti yang sama, jadi aturan di
    // sini sengaja disamakan dengannya - kalau tidak, panel menampilkan sesi
    // sebagai terbuka sementara halamannya menolak membukanya.
    let previous: (typeof siblings)[0] | null = null;
    previous = index > 0 ? siblings[index - 1] : null;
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
    previous = index > 0 ? siblings[index - 1] : null;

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

  /**
   * Hitungan ringkas untuk kepala tiap tab program.
   *
   * Idenya diambil dari blok ringkasan pada halaman belajar bisa.ai: sebelum
   * daftar panjangnya, student melihat dulu berapa yang sudah beres dan berapa
   * yang belum. Sebelum ini tiap tab langsung menyodorkan daftar minggu tanpa
   * memberi gambaran keseluruhan.
   *
   * Semuanya COUNT, bukan pengambilan baris: yang ditampilkan memang hanya
   * angkanya, dan daftar isinya tetap diambil per minggu seperti sebelumnya.
   */
  async findLearningStats(courseId: string, userId: string) {
    const em = this.sessionRepository.manager;

    // CATATAN PENTING soal query builder TypeORM:
    // `.where()` MENGGANTI seluruh kondisi yang sudah dirangkai sebelumnya,
    // bukan menambah. Versi pertama fungsi ini memanggil `.where(course)` di
    // akhir rantai, sehingga semua `.andWhere(user/status)` terhapus dan tiap
    // hitungan "disetujui" maupun "ditolak" mengembalikan angka yang sama:
    // jumlah seluruh baris pada program itu. Terlihat langsung begitu
    // ringkasannya ditampilkan - 6 disetujui DAN 6 ditolak dari total 6.
    // Karena itu kondisi program dipasang sebagai `.where()` PERTAMA.
    const forCourse = <T extends import('typeorm').ObjectLiteral>(
      qb: import('typeorm').SelectQueryBuilder<T>,
      alias: string,
    ) => qb.where(`${alias}.courseId = :courseId`, { courseId });

    // Hitungan "sudah beres" memakai DISTINCT pada induknya: satu sesi bisa
    // punya lebih dari satu baris absensi, dan satu tugas lebih dari satu
    // jawaban. Tanpa DISTINCT, angkanya bisa melebihi totalnya - kuis sempat
    // tampil "2 dari 1 lulus".
    const countDistinct = async <T extends import('typeorm').ObjectLiteral>(
      qb: import('typeorm').SelectQueryBuilder<T>,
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
      // LULUS, bukan TERBUKA. Hitungan ini dulu memakai QuizProgress dengan
      // `process = true`, padahal baris itu dibuat saat logbook sesi terakhir
      // sebuah minggu disetujui (logbook.service.ts:228) - artinya kuisnya baru
      // TERBUKA. Akibatnya ringkasan menulis '1 dari 1 kuis lulus' untuk kuis
      // yang belum pernah dikerjakan sama sekali. Lulus = ada nilai yang
      // mencapai minimum_score kuisnya.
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

  /**
   * Hitungan per minggu untuk kepala akordeon di tab Attendance, Assignment,
   * dan Quiz.
   *
   * Kepala minggu sebelumnya hanya menulis "Week 1" beserta deskripsi yang
   * sering cuma mengulang nomornya, jadi satu-satunya cara tahu ada apa di
   * dalam sebuah minggu adalah membukanya satu per satu. Hitungan ini dirender
   * langsung di kepala supaya minggu bisa dilewati tanpa dibuka.
   *
   * Dua catatan yang sama dengan findLearningStats berlaku di sini:
   * `.where()` MENGGANTI seluruh kondisi sebelumnya - karena itu kondisi
   * program selalu jadi `.where()` PERTAMA - dan hitungan "sudah beres"
   * memakai COUNT(DISTINCT induk), sebab satu sesi bisa punya lebih dari satu
   * baris absensi dan satu tugas lebih dari satu jawaban.
   */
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
    const forCourse = <T extends import('typeorm').ObjectLiteral>(
      qb: import('typeorm').SelectQueryBuilder<T>,
    ) => qb.where('w.courseId = :courseId', { courseId });

    // Satu baris per minggu: { weekId, c }. Minggu tanpa baris sama sekali
    // tidak muncul di hasil, jadi pembacanya harus tahan nilai kosong -
    // itulah gunanya `blank()`.
    const perWeek = async <T extends import('typeorm').ObjectLiteral>(
      qb: import('typeorm').SelectQueryBuilder<T>,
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
      // TERBUKA: baris QuizProgress dibuat saat logbook sesi terakhir minggu
      // itu disetujui. Bukan tanda lulus.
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
      // LULUS: ada nilai yang mencapai minimum_score kuisnya.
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

  async findWeeks(courseId: string, userId: string) {
    const course = await this.findOne(courseId);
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

  // async findWeeksWithUnlock(courseId: string, userId: string) {
  //   const weeks = await this.weeksRepository
  //     .createQueryBuilder('weeks')
  //     .leftJoinAndSelect('weeks.session', 'session')
  //     .leftJoinAndSelect('session.materials', 'materials')
  //     .leftJoinAndSelect(
  //       'session.sessionProgress',
  //       'sessionProgress',
  //       'sessionProgress.userId = :userId',
  //       { userId },
  //     )
  //     .where('weeks.courseId = :courseId', { courseId })
  //     .orderBy('weeks.week_number', 'ASC')
  //     .getMany();

  //   return weeks.map((week, index) => {
  //     let isUnlocked = index === 0;
  //     if (index > 0) {
  //       const prevWeek = weeks[index - 1];
  //       isUnlocked = prevWeek.session.some((session) =>
  //         session.sessionProgress.some((sp) => sp.isAttended),
  //       );
  //     }
  //     return { ...week, isUnlocked };
  //   });
  // }

  async findLastWeek(courseId: string) {
    const weeks = await this.weeksRepository.find({
      where: { course: { id: courseId }, isFinal: true },
    });
    if (weeks.length) {
      return true;
    } else {
      return false;
    }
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
              mentors: {
                name: true,
              },
              category: {
                name: true,
              },
              courseType: {
                nameClassesType: true,
              },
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
              mentors: {
                name: true,
              },
              category: {
                name: true,
              },
              courseType: {
                nameClassesType: true,
              },
            },
          },
        },
      },
    });
  }

  async findUser() {
    return await this.userRepository.find({ where: { role: 'user' } });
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

  async findCategory() {
    return await this.categoryRepository.find({
      order: { name: 'ASC' },
    });
  }
  async findCourseTypes() {
    return await this.courseTypeRepository.find();
  }

  async findAll() {
    return await this.courseRepository.find({ relations: ['category'] });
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
    userId?: string; // kalau ada = admin, kalau tidak = super_admin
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

    // Filter by mentor (admin only)
    if (params.userId) {
      query
        .innerJoin('course.mentorings', 'm')
        .andWhere('m.userId = :userId', { userId: params.userId });
    }

    // Filter by mentor user id (super admin)
    if (params.mentor) {
      query
        .innerJoin('course.mentorings', 'filterMentoring')
        .andWhere('filterMentoring.userId = :mentorUserId', {
          mentorUserId: params.mentor,
        });
    }

    // Filter by category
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
      // Default: sembunyikan program berstatus 'done' (Completed) dari list
      query.andWhere(
        '(course.status != :excludeCompletedStatus OR course.status IS NULL)',
        { excludeCompletedStatus: 'done' },
      );
    }

    query.skip((page - 1) * limit).take(limit);

    const [data, total] = await query.getManyAndCount();
    return { data, total };
  }

  async findAllLaunch() {
    return await this.courseRepository.find({
      where: { launch: true },
      relations: ['category'],
    });
  }

  async findStudent(id: string) {
    return await this.userRepository.find({
      where: { userCourses: { course: { id: id } } },
    });
  }

  async findAllCourses() {
    return await this.courseRepository.find({
      relations: ['userCourses', 'category', 'mentorings', 'mentorings.user'],
    });
  }

  async allClassExcept(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['category', 'courseType'],
    });

    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const usedIds = [courseId];
    const results: Course[] = [];

    // 1. category & courseType sama (1 data)
    const sameAll = await this.courseRepository.find({
      where: {
        id: Not(In(usedIds)),
        launch: true,
        category: { id: course.category.id },
        courseType: { id: course.courseType.id },
      },
      relations: ['userCourses', 'category', 'courseType'],
      order: { createdAt: 'DESC' },
      take: 1,
    });

    results.push(...sameAll);
    usedIds.push(...sameAll.map((k) => k.id));

    // 2. category sama (1 data)
    const sameKategori = await this.courseRepository.find({
      where: {
        id: Not(In(usedIds)),
        launch: true,
        category: { id: course.category.id },
      },
      relations: ['userCourses', 'category', 'courseType'],
      order: { createdAt: 'DESC' },
      take: 1,
    });

    results.push(...sameKategori);
    usedIds.push(...sameKategori.map((k) => k.id));

    // 3. courseType sama (1 data)
    const sameJenis = await this.courseRepository.find({
      where: {
        id: Not(In(usedIds)),
        launch: true,
        courseType: { id: course.courseType.id },
      },
      relations: ['userCourses', 'category', 'courseType'],
      order: { createdAt: 'DESC' },
      take: 1,
    });

    results.push(...sameJenis);
    usedIds.push(...sameJenis.map((k) => k.id));
    // ðŸ”¥ fallback kalau kurang dari 3
    if (results.length < 3) {
      const remaining = 3 - results.length;

      const filler = await this.courseRepository
        .createQueryBuilder('course')
        .leftJoinAndSelect('course.userCourses', 'userCourses')
        .leftJoinAndSelect('course.category', 'category')
        .leftJoinAndSelect('course.courseType', 'courseType')
        .where('course.id NOT IN (:...ids)', { ids: usedIds })
        .andWhere('course.launch = true')
        .orderBy('RANDOM()')
        .limit(remaining)
        .getMany();

      results.push(...filler);
    }

    return results;
  }

  async checkUserInCourse(courseId: string, userId: string) {
    return await this.userCourseRepository.findOne({
      where: { course: { id: courseId }, user: { id: userId } },
    });
  }

  async findTechnologies() {
    return await this.technologiesRepository.find();
  }

  async findCourseTechnologies(courseId: string) {
    return await this.technologiesRepository.find({
      where: { course: { id: courseId } },
    });
  }

  async findCourseQuestions(courseId: string) {
    return await this.courseQuestionRepository.find({
      where: { course: { id: courseId } },
      order: { createdAt: 'ASC' },
    });
  }

  async findProgramBenefit(courseId: string) {
    return await this.programBenefitRepository.find({
      where: { course: { id: courseId } },
      order: { createdAt: 'ASC' },
    });
  }

  async findCourseParticipants(courseId: string) {
    return await this.participantsRepository.find({
      where: { course: { id: courseId } },
      order: { createdAt: 'ASC' },
    });
  }

  async findCourseFlows(courseId: string) {
    return await this.courseFlowRepository.find({
      where: { course: { id: courseId } },
      order: { createdAt: 'ASC', sequence: 'ASC' },
    });
  }

  async findOneCourse(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: [
        'category',
        'category.benefit_category',
        'category.courseTypes',
        'courseType',
        'technologies',
        'userCourses',
        'weeks',
        'programBenefits',
        'participants',
        'courseFlow',
      ],
      order: {
        courseFlow: { createdAt: 'ASC', sequence: 'ASC' },
      },
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }
    return course;
  }

  async findOneUserCourse(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId, launch: true },
      relations: [
        'category',
        'category.benefit_category',
        'courseType',
        'userCourses',
        'userCourses.user',
        'programBenefits',
        'participants',
        'courseFlow',
      ],
      order: {
        courseFlow: { createdAt: 'ASC', sequence: 'ASC' },
      },
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }
    return course;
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

  async findOneUserLaunchCourse(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['category', 'courseType', 'userCourses', 'userCourses.user'],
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

  async findCourseMentors(courseId: string) {
    return await this.mentorRepository.find({
      where: { course: { id: courseId } },
      relations: ['technologies'],
    });
  }

  async findCourseUsers(courseId: string) {
    return await this.userCourseRepository.find({
      where: { course: { id: courseId } },
      relations: ['user'],
    });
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
          category: {
            id: true,
            name: true,
          },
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
          category: {
            id: true,
            name: true,
          },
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

  async findCourseInstallments(courseId: string) {
    const installments = await this.installmentsRepository.find({
      where: { course: { id: courseId } },
      relations: ['payment'],
      order: { month: 'ASC' },
    });

    return installments.map((i) => ({
      ...i,
      hasPayment: (i.payment || []).length > 0,
      dueDates: dateHelpers.toDateOnlyArray(i.dueDates),
    }));
  }

  async _unusedFindCourseInstallments(courseId: string) {
    const installments = await this.installmentsRepository.find({
      where: { course: { id: courseId } },
      order: { month: 'ASC' },
    });

    return installments.map((i) => ({
      ...i,
      dueDates: dateHelpers.toDateOnlyArray(i.dueDates),
    }));
  }

  async findCourseAlumni(courseId: string) {
    return await this.alumniRepository.find({
      where: { course: { id: courseId } },
    });
  }

  async findCoursePortfolios(courseId: string) {
    return await this.portfolioRepository
      .createQueryBuilder('portfolio')
      .leftJoin('portfolio.course', 'course')
      .leftJoinAndSelect('portfolio.user', 'user')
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
      ])
      .where('course.id = :courseId', { courseId })
      .orderBy('portfolio.createdAt', 'DESC')
      .getMany();
  }

  async findCourseMentoring(courseId: string) {
    return await this.userRepository.findOne({
      where: { mentoring: { course: { id: courseId } } },
    });
  }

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

    // Validasi aturan transisi bertahap:
    // unlaunch -> launch
    // launch -> unlaunch (rollback diizinkan sebelum pembelajaran)
    // launch -> learning
    // learning -> done
    // done -> terminal state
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
    // Sinkronkan launch: hanya 'launch' yang membuka pendaftaran baru di landing page publik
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
      throw new NotFoundException(`Program not found`);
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
        throw new NotFoundException(`Category not found`);
      }

      course.category = category;
    }

    if (updateCourseDto.courseTypeId) {
      const courseType = await this.courseTypeRepository.findOne({
        where: { id: updateCourseDto.courseTypeId },
      });

      if (!courseType) {
        throw new NotFoundException(`Program type not found`);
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
    // Relation-key tidak boleh ikut menjadi kolom entity via Object.assign.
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

    const saved = await this.courseRepository.save(course);
    return saved;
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

  async deleteFile(url: string) {
    if (!url) return;

    try {
      const filePath = path.join(process.cwd(), 'public', url);

      await fs.unlink(filePath);
    } catch {
      // ignore
    }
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

      // Silabus pertama (idx === 0) selalu terbuka.
      // Silabus berikutnya hanya terbuka jika silabus sebelumnya terbuka DAN lulus kuis.
      const isUnlocked = idx === 0 ? true : previousPassed;

      // Lulus hanya jika silabus dalam status terbuka, memiliki kuis, dan skor >= minScore.
      // Jika belum ada kuis, belum bisa lulus kuis (isPassed = false).
      const isPassed =
        isUnlocked && quiz
          ? bestScore !== null && bestScore >= minScore
          : false;

      const prevSyllabus = idx > 0 ? syllabuses[idx - 1] : null;
      const prevQuiz = prevSyllabus?.quiz?.[0] || null;
      const prevMinScore = prevQuiz?.minScore ?? 80;
      const prevHasQuiz = !!prevQuiz;

      // Izin untuk membuka silabus berikutnya: HANYA jika silabus saat ini terbuka DAN lulus kuis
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
}
