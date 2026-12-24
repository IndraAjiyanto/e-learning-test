import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Course } from 'src/entities/course.entity';
import { Payment } from 'src/entities/payment.entity';
import { User } from 'src/entities/user.entity';
import { Voucher } from 'src/entities/voucher.entity';
import { ApiVoucherController } from './api-voucher.controller';
import { VoucherMutationService } from './services/voucher-mutation.service';
import { VoucherQueryService } from './services/voucher-query.service';
import { VoucherController } from './voucher.controller';
import { VoucherService } from './voucher.service';

@Module({
  // Daftarkan Voucher, Course, User, dan Payment agar repository-nya bisa di-inject di service
  imports: [TypeOrmModule.forFeature([Voucher, Course, User, Payment])],
  controllers: [VoucherController, ApiVoucherController],
  providers: [VoucherQueryService, VoucherMutationService, VoucherService],
  exports: [VoucherService],
})
export class VoucherModule {}
