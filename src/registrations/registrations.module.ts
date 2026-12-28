import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule } from 'src/common/common.module';
import { Course } from 'src/entities/course.entity';
import { Payment } from 'src/entities/payment.entity';
import { Registration } from 'src/entities/registration.entity';
import { User } from 'src/entities/user.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';
import { RegistrationMediaService } from './services/registration-media.service';
import { RegistrationMutationService } from './services/registration-mutation.service';
import { RegistrationQueryService } from './services/registration-query.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Course, User, Registration, UserCourse, Payment]),
    CommonModule,
    InvoiceModule,
  ],
  controllers: [RegistrationsController],
  providers: [
    RegistrationsService,
    RegistrationQueryService,
    RegistrationMutationService,
    RegistrationMediaService,
  ],
  exports: [RegistrationsService],
})
export class RegistrationsModule {}
