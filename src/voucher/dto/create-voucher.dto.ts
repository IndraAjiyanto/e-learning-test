import { VoucherType } from 'src/entities/voucher.entity';

export class CreateVoucherDto {
  code_voucher: string;
  type: VoucherType;
  percent?: any;
  quota?: any;
  active?: any;
  courseIds?: any;
  allowed_user_ids?: any;
}
