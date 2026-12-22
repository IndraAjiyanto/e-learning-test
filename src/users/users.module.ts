import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule } from 'src/common/common.module';
import { EmailService } from 'src/common/email/email.service';
import { Certificates } from 'src/entities/certificate.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Score } from 'src/entities/score.entity';
import { User } from 'src/entities/user.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { UserAccountService } from './services/user-account.service';
import { UserProfileService } from './services/user-profile.service';
import { UserVerificationService } from './services/user-verification.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Certificates,
      User,
      Course,
      Portofolios,
      Quiz,
      QuizProgress,
      Weeks,
      UserCourse,
      Score,
      Logbook,
      CourseType,
    ]),
    CommonModule,
  ],
  controllers: [UsersController],
  providers: [
    UsersService,
    UserVerificationService,
    UserAccountService,
    UserProfileService,
    EmailService,
  ],
  exports: [
    UsersService,
    UserVerificationService,
    UserAccountService,
    UserProfileService,
  ],
})
export class UsersModule {}
