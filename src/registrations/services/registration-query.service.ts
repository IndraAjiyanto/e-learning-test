import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { Course } from 'src/entities/course.entity';
import { Payment } from 'src/entities/payment.entity';
import { Registration } from 'src/entities/registration.entity';
import { UserCourse } from 'src/entities/user_course.entity';

@Injectable()
export class RegistrationQueryService {
  constructor(
    @InjectRepository(Registration)
    private readonly registrationRepository: Repository<Registration>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
  ) {}

  async checkRegistration(userId: string, courseId: string): Promise<boolean> {
    const registration = await this.registrationRepository.find({
      where: {
        user: { id: userId },
        course: { id: courseId },
        process: Not('rejected'),
      },
    });
    return registration.length === 0;
  }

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

  async findAll(): Promise<Registration[]> {
    return await this.registrationRepository.find({
      relations: ['user', 'course', 'payment', 'payment.invoice'],
    });
  }

  async findRegistration(userId: string): Promise<Registration[]> {
    return await this.registrationRepository.find({
      where: { user: { id: userId } },
      relations: ['course', 'course.category', 'payment', 'payment.invoice'],
    });
  }

  async findOneOrNull(id: string): Promise<Registration | null> {
    return await this.registrationRepository.findOne({
      where: { id },
      relations: ['user', 'course', 'payment', 'payment.invoice'],
    });
  }

  async findOne(id: string): Promise<Registration> {
    const registration = await this.findOneOrNull(id);
    if (!registration) {
      throw new NotFoundException('registration not found');
    }
    return registration;
  }
}
