import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Payment } from 'src/entities/payment.entity';
import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { Registration } from 'src/entities/registration.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { Session } from 'src/entities/session.entity';

@Injectable()
export class PaymentEnrollmentService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Registration)
    private readonly registrationRepository: Repository<Registration>,
    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,
    @InjectRepository(WeekProgress)
    private readonly weekProgressRepository: Repository<WeekProgress>,
    @InjectRepository(SessionProgress)
    private readonly sessionProgressRepository: Repository<SessionProgress>,
    @InjectRepository(Weeks)
    private readonly weeksRepository: Repository<Weeks>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
  ) {}

  async checkQuota(courseId: string, existingCourse?: Course): Promise<void> {
    const course =
      existingCourse ||
      (await this.courseRepository.findOne({
        where: { id: courseId },
      }));
    if (!course) return;

    if (
      course.quota !== null &&
      course.quota !== undefined &&
      course.quota > 0
    ) {
      const [pendingCount, enrolledCount] = await Promise.all([
        course.checkPaid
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
      if (pendingCount + enrolledCount >= course.quota) {
        throw new BadRequestException(
          'Kuota peserta untuk program ini sudah penuh',
        );
      }
    }
  }

  async countEnrolledStudents(courseId: string): Promise<number> {
    return await this.userCourseRepository.count({
      where: { course: { id: courseId } },
    });
  }

  async isCourseFull(courseId: string): Promise<boolean> {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });
    if (
      !course ||
      course.quota === null ||
      course.quota === undefined ||
      course.quota <= 0
    ) {
      return false;
    }
    const [pendingCount, enrolledCount] = await Promise.all([
      course.checkPaid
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
    return pendingCount + enrolledCount >= course.quota;
  }

  async addUserToCourse(userId: string, courseId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: [],
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['weeks', 'weeks.session'],
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const alreadyJoined = await this.userCourseRepository.findOne({
      where: { user: { id: userId }, course: { id: courseId } },
    });
    if (alreadyJoined) {
      throw new BadRequestException('User already joined the program');
    }

    if (
      course.quota !== null &&
      course.quota !== undefined &&
      course.quota > 0
    ) {
      const enrolledCount = await this.userCourseRepository.count({
        where: { course: { id: courseId } },
      });
      if (enrolledCount >= course.quota) {
        throw new BadRequestException(
          'Kuota peserta untuk program ini sudah penuh',
        );
      }
    }

    const userCourses = this.userCourseRepository.create({
      progress: false,
      user,
      course,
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
        const existingWeekProgress = await this.weekProgressRepository.findOne({
          where: {
            week: { id: weeks.id },
            user: { id: userId },
          },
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
              where: { session: { id: session.id }, user: { id: userId } },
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

  async removeCourseUser(
    userId: string,
    courseId: string,
  ): Promise<UserCourse> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const userCourse = await this.userCourseRepository.findOne({
      where: { user: { id: userId }, course: { id: courseId } },
    });
    if (!userCourse) {
      throw new BadRequestException('User is not enrolled in this program');
    }

    return await this.userCourseRepository.remove(userCourse);
  }

  async findCourse(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['weeks', 'category', 'installments'],
    });
    if (!course) {
      return;
    }
    return course;
  }

  async findCourseById(courseId: string) {
    return this.courseRepository.findOneBy({ id: courseId });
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
