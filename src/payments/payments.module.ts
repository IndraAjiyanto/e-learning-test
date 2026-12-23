import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule } from 'src/common/common.module';
import { Course } from 'src/entities/course.entity';
import { Installment } from 'src/entities/installment.entity';
import { Payment } from 'src/entities/payment.entity';
import { Registration } from 'src/entities/registration.entity';
import { Session } from 'src/entities/session.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { User } from 'src/entities/user.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { InstallmentPaymentModule } from 'src/installment_payment/installment-payment.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { PaymentSettingsModule } from 'src/payment-settings/payment-settings.module';
import { VoucherModule } from 'src/voucher/voucher.module';
import { ApiPaymentController } from './api-payment.controller';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymentCheckoutService } from './services/payment-checkout.service';
import { PaymentEnrollmentService } from './services/payment-enrollment.service';
import { PaymentInstallmentQueryService } from './services/payment-installment-query.service';
import { PaymentWorkflowService } from './services/payment-workflow.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Installment,
      Course,
      User,
      Payment,
      UserCourse,
      Registration,
      WeekProgress,
      SessionProgress,
      Weeks,
      Session,
    ]),
    CommonModule,
    VoucherModule,
    forwardRef(() => InvoiceModule),
    InstallmentPaymentModule,
    PaymentSettingsModule,
  ],
  controllers: [PaymentsController, ApiPaymentController],
  providers: [
    PaymentsService,
    PaymentEnrollmentService,
    PaymentCheckoutService,
    PaymentInstallmentQueryService,
    PaymentWorkflowService,
  ],
  exports: [
    PaymentsService,
    PaymentEnrollmentService,
    PaymentCheckoutService,
    PaymentInstallmentQueryService,
    PaymentWorkflowService,
  ],
})
export class PaymentsModule {}
