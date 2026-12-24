import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { Voucher } from 'src/entities/voucher.entity';

export interface VoucherUsageStats {
  used: number;
  approved: number;
  pending: number;
}

export interface VoucherListItem extends Voucher {
  target_users_label: string;
  used_count: number;
  approved_count: number;
  pending_count: number;
  remaining_quota: number | null;
}

export interface VoucherIndexViewData {
  vouchers: VoucherListItem[];
  fallbackError?: string;
}

export interface VoucherFormOptionsViewData {
  courses: Course[];
  users: User[];
}

export interface VoucherEditUsageViewData extends VoucherUsageStats {
  remaining: number | null;
  isExhausted: boolean;
}

export type VoucherEditFormViewResult =
  | {
      status: 'ok';
      voucher: Voucher;
      usage: VoucherEditUsageViewData;
      courses: Course[];
      users: User[];
    }
  | {
      status: 'not_found';
      message: string;
    };

export type VoucherMutationResult =
  | { status: 'ok'; voucher: Voucher }
  | { status: 'duplicate' }
  | { status: 'failed'; message: string };

export type VoucherDeleteResult =
  | { status: 'ok' }
  | { status: 'failed'; message: string };

export interface VoucherValidationResult {
  discountAmount: number;
  finalTotal: number;
  voucher: Voucher;
}

export interface ValidateVoucherApiPayload {
  code?: string;
  courseId?: string;
  subtotal?: number | string;
}

export type VoucherApiValidateResult =
  | {
      statusCode: 200;
      body: {
        status: 'success';
        data: {
          subtotal: number;
          discount_amount: number;
          final_total: number;
          promo_code: string;
        };
        message: string;
      };
    }
  | {
      statusCode: 400 | 401;
      body: {
        status: 'error';
        message: string;
      };
    };
