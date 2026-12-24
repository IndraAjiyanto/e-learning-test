import { BadRequestException, ConflictException } from '@nestjs/common';
import { User } from 'src/entities/user.entity';
import { Voucher } from 'src/entities/voucher.entity';
import { UpdateVoucherDto } from '../dto/update-voucher.dto';
import {
  VoucherEditUsageViewData,
  VoucherListItem,
  VoucherUsageStats,
} from '../voucher.types';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const EMPTY_VOUCHER_USAGE: VoucherUsageStats = {
  used: 0,
  approved: 0,
  pending: 0,
};

export function normalizeVoucherCode(code: string | null | undefined): string {
  return (code ?? '').trim();
}

export function normalizeVoucherCodeKey(
  code: string | null | undefined,
): string {
  return normalizeVoucherCode(code).toLowerCase();
}

export function normalizePromoCode(code: string): string {
  return code.trim().toUpperCase();
}

export function parseVoucherBool(val: unknown): boolean {
  let v = val;
  if (Array.isArray(v)) v = v[v.length - 1];
  if (typeof v === 'string') return v === 'true';
  return !!v;
}

export function parseVoucherPercent(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isNaN(n) ? null : n;
}

export function parseVoucherQuota(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const raw = typeof val === 'string' ? val.trim() : val;
  if (raw === '') return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new BadRequestException(
      'Voucher quota must be a whole number greater than or equal to 1.',
    );
  }
  return n;
}

export function isValidVoucherUuid(id: unknown): id is string {
  return typeof id === 'string' && UUID_REGEX.test(id);
}

export function parseVoucherUuidList(val: unknown): string[] {
  if (val === undefined || val === null) return [];
  const arr = Array.isArray(val) ? val : [val];
  return arr
    .map((item) => String(item).trim())
    .filter((s: string) => s.length > 0 && UUID_REGEX.test(s));
}

/**
 * Deteksi konflik kode voucher, baik dari ConflictException service maupun
 * pelanggaran unique constraint PostgreSQL (23505) akibat race condition.
 */
export function isDuplicateVoucherCodeError(error: unknown): boolean {
  if (error instanceof ConflictException) return true;
  const err = error as { message?: string; detail?: string; code?: string };
  return (
    err?.code === '23505' ||
    /code_voucher/i.test(err?.detail ?? '') ||
    /duplicate key value/i.test(err?.message ?? '')
  );
}

export function extractVoucherErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  const maybeMessage = (error as { message?: unknown })?.message;
  if (typeof maybeMessage === 'string' && maybeMessage.length > 0) {
    return maybeMessage;
  }
  return fallback;
}

export function formatVoucherTargetUsersLabel(
  allowedUsers?: User[] | null,
): string {
  if (!allowedUsers || allowedUsers.length === 0) {
    return 'Public (All Users)';
  }
  return allowedUsers
    .map((u) => u.username || u.email || `ID:${u.id}`)
    .join(', ');
}

export function calculateRemainingQuota(
  quota: number | null | undefined,
  used: number,
): number | null {
  if (quota === null || quota === undefined) return null;
  return Math.max(0, quota - used);
}

export function buildVoucherListItems(
  vouchers: Voucher[],
  usageMap: Map<string, VoucherUsageStats>,
): VoucherListItem[] {
  return vouchers.map((voucher) => {
    const usage =
      usageMap.get(normalizeVoucherCodeKey(voucher.code_voucher)) ??
      EMPTY_VOUCHER_USAGE;
    return {
      ...voucher,
      target_users_label: formatVoucherTargetUsersLabel(voucher.allowed_users),
      used_count: usage.used,
      approved_count: usage.approved,
      pending_count: usage.pending,
      remaining_quota: calculateRemainingQuota(voucher.quota, usage.used),
    };
  });
}

export function buildVoucherEditUsage(
  quota: number | null | undefined,
  usageStats: VoucherUsageStats,
): VoucherEditUsageViewData {
  const hasQuota = quota !== null && quota !== undefined;
  return {
    ...usageStats,
    remaining: calculateRemainingQuota(quota, usageStats.used),
    isExhausted: hasQuota && usageStats.used >= quota,
  };
}

export function calculateVoucherDiscount(
  voucher: Pick<Voucher, 'type' | 'percent'>,
  subtotal: number,
): { discountAmount: number; finalTotal: number } {
  let discountAmount = 0;
  if (voucher.type === 'free') {
    discountAmount = subtotal;
  } else if (voucher.type === 'discount' && voucher.percent) {
    discountAmount = subtotal * (voucher.percent / 100);
  }

  if (discountAmount <= 0) {
    throw new Error(
      'Voucher ini tidak memberikan potongan harga. Silakan periksa konfigurasi persentase diskon di menu admin.',
    );
  }

  if (discountAmount > subtotal) {
    discountAmount = subtotal;
  }

  const finalTotal = Math.max(0, subtotal - discountAmount);
  return { discountAmount, finalTotal };
}

export function normalizeVoucherUpdateFormDto(
  dto: UpdateVoucherDto,
): UpdateVoucherDto {
  return {
    ...dto,
    courseIds: dto.courseIds ?? [],
    allowed_user_ids: dto.allowed_user_ids ?? [],
  };
}
