import { BadRequestException, ConflictException } from '@nestjs/common';
import { User } from 'src/entities/user.entity';
import { Voucher } from 'src/entities/voucher.entity';
import {
  buildVoucherEditUsage,
  buildVoucherListItems,
  calculateRemainingQuota,
  calculateVoucherDiscount,
  extractVoucherErrorMessage,
  formatVoucherTargetUsersLabel,
  isDuplicateVoucherCodeError,
  isValidVoucherUuid,
  normalizePromoCode,
  normalizeVoucherCode,
  normalizeVoucherCodeKey,
  normalizeVoucherUpdateFormDto,
  parseVoucherBool,
  parseVoucherPercent,
  parseVoucherQuota,
  parseVoucherUuidList,
} from './voucher.mapper';

describe('voucher.mapper', () => {
  describe('code normalization', () => {
    it('normalizes voucher codes and keys safely', () => {
      expect(normalizeVoucherCode('  PROMO10  ')).toBe('PROMO10');
      expect(normalizeVoucherCode(undefined)).toBe('');
      expect(normalizeVoucherCodeKey('  PROMO10  ')).toBe('promo10');
      expect(normalizeVoucherCodeKey(null)).toBe('');
      expect(normalizePromoCode('  diskon50 ')).toBe('DISKON50');
    });
  });

  describe('parseVoucherBool', () => {
    it('handles boolean, string, and repeated form array values', () => {
      expect(parseVoucherBool(true)).toBe(true);
      expect(parseVoucherBool(false)).toBe(false);
      expect(parseVoucherBool('true')).toBe(true);
      expect(parseVoucherBool('false')).toBe(false);
      expect(parseVoucherBool(['false', 'true'])).toBe(true);
      expect(parseVoucherBool(['true', 'false'])).toBe(false);
    });
  });

  describe('parseVoucherPercent', () => {
    it('parses numeric strings and returns null for empty or invalid values', () => {
      expect(parseVoucherPercent('25')).toBe(25);
      expect(parseVoucherPercent(12.5)).toBe(12.5);
      expect(parseVoucherPercent('')).toBeNull();
      expect(parseVoucherPercent(null)).toBeNull();
      expect(parseVoucherPercent(undefined)).toBeNull();
      expect(parseVoucherPercent('abc')).toBeNull();
    });
  });

  describe('parseVoucherQuota', () => {
    it('returns null for empty or nullish values', () => {
      expect(parseVoucherQuota(null)).toBeNull();
      expect(parseVoucherQuota(undefined)).toBeNull();
      expect(parseVoucherQuota('')).toBeNull();
      expect(parseVoucherQuota('   ')).toBeNull();
    });

    it('parses positive integers and rejects invalid quotas', () => {
      expect(parseVoucherQuota('10')).toBe(10);
      expect(parseVoucherQuota(1)).toBe(1);
      expect(() => parseVoucherQuota('0')).toThrow(BadRequestException);
      expect(() => parseVoucherQuota('-3')).toThrow(BadRequestException);
      expect(() => parseVoucherQuota('1.5')).toThrow(BadRequestException);
      expect(() => parseVoucherQuota('abc')).toThrow(BadRequestException);
    });
  });

  describe('UUID helpers', () => {
    const uuid1 = '11111111-1111-4111-8111-111111111111';
    const uuid2 = '22222222-2222-4222-8222-222222222222';

    it('validates single UUID values', () => {
      expect(isValidVoucherUuid(uuid1)).toBe(true);
      expect(isValidVoucherUuid('not-a-uuid')).toBe(false);
      expect(isValidVoucherUuid(123)).toBe(false);
    });

    it('extracts valid UUIDs from single value or arrays', () => {
      expect(parseVoucherUuidList(undefined)).toEqual([]);
      expect(parseVoucherUuidList(null)).toEqual([]);
      expect(parseVoucherUuidList(` ${uuid1} `)).toEqual([uuid1]);
      expect(parseVoucherUuidList([uuid1, 'invalid', '', uuid2])).toEqual([
        uuid1,
        uuid2,
      ]);
    });
  });

  describe('error helpers', () => {
    it('detects duplicate voucher code errors from ConflictException or PG errors', () => {
      expect(isDuplicateVoucherCodeError(new ConflictException('dup'))).toBe(
        true,
      );
      expect(isDuplicateVoucherCodeError({ code: '23505' })).toBe(true);
      expect(
        isDuplicateVoucherCodeError({
          detail: 'Key (code_voucher)=(ABC) already exists.',
        }),
      ).toBe(true);
      expect(
        isDuplicateVoucherCodeError({
          message: 'duplicate key value violates unique constraint',
        }),
      ).toBe(true);
      expect(isDuplicateVoucherCodeError(new Error('other error'))).toBe(false);
    });

    it('extracts error messages with fallback', () => {
      expect(extractVoucherErrorMessage(new Error('Boom'), 'Fallback')).toBe(
        'Boom',
      );
      expect(
        extractVoucherErrorMessage({ message: 'Custom' }, 'Fallback'),
      ).toBe('Custom');
      expect(extractVoucherErrorMessage({}, 'Fallback')).toBe('Fallback');
      expect(extractVoucherErrorMessage(null, 'Fallback')).toBe('Fallback');
    });
  });

  describe('view-model helpers', () => {
    it('formats target users label with username, email, or ID fallback', () => {
      expect(formatVoucherTargetUsersLabel([])).toBe('Public (All Users)');
      expect(formatVoucherTargetUsersLabel(undefined)).toBe(
        'Public (All Users)',
      );
      expect(
        formatVoucherTargetUsersLabel([
          { id: 'u1', username: 'alice', email: 'a@example.com' } as User,
          { id: 'u2', username: '', email: 'b@example.com' } as User,
          { id: 'u3', username: '', email: '' } as User,
        ]),
      ).toBe('alice, b@example.com, ID:u3');
    });

    it('calculates remaining quota safely', () => {
      expect(calculateRemainingQuota(null, 3)).toBeNull();
      expect(calculateRemainingQuota(undefined, 3)).toBeNull();
      expect(calculateRemainingQuota(10, 3)).toBe(7);
      expect(calculateRemainingQuota(5, 8)).toBe(0);
    });

    it('builds enriched voucher list items from usage map', () => {
      const vouchers = [
        {
          id: 'v1',
          code_voucher: 'PROMO10',
          quota: 10,
          allowed_users: [{ id: 'u1', username: 'indra' } as User],
        } as Voucher,
        {
          id: 'v2',
          code_voucher: 'UNLIM',
          quota: null,
          allowed_users: [],
        } as unknown as Voucher,
      ];
      const usageMap = new Map([
        ['promo10', { used: 3, approved: 3, pending: 1 }],
      ]);

      const items = buildVoucherListItems(vouchers, usageMap);

      expect(items).toEqual([
        expect.objectContaining({
          id: 'v1',
          target_users_label: 'indra',
          used_count: 3,
          approved_count: 3,
          pending_count: 1,
          remaining_quota: 7,
        }),
        expect.objectContaining({
          id: 'v2',
          target_users_label: 'Public (All Users)',
          used_count: 0,
          approved_count: 0,
          pending_count: 0,
          remaining_quota: null,
        }),
      ]);
    });

    it('builds edit usage metadata with exhausted flag', () => {
      expect(
        buildVoucherEditUsage(5, { used: 5, approved: 5, pending: 1 }),
      ).toEqual({
        used: 5,
        approved: 5,
        pending: 1,
        remaining: 0,
        isExhausted: true,
      });

      expect(
        buildVoucherEditUsage(null, { used: 5, approved: 5, pending: 0 }),
      ).toEqual({
        used: 5,
        approved: 5,
        pending: 0,
        remaining: null,
        isExhausted: false,
      });
    });
  });

  describe('calculateVoucherDiscount', () => {
    it('calculates free and percentage discounts and clamps to subtotal', () => {
      expect(
        calculateVoucherDiscount({ type: 'free', percent: null }, 150000),
      ).toEqual({ discountAmount: 150000, finalTotal: 0 });

      expect(
        calculateVoucherDiscount({ type: 'discount', percent: 20 }, 100000),
      ).toEqual({ discountAmount: 20000, finalTotal: 80000 });

      expect(
        calculateVoucherDiscount({ type: 'discount', percent: 150 }, 100000),
      ).toEqual({ discountAmount: 100000, finalTotal: 0 });
    });

    it('throws when voucher yields no discount', () => {
      expect(() =>
        calculateVoucherDiscount({ type: 'discount', percent: 0 }, 100000),
      ).toThrow('Voucher ini tidak memberikan potongan harga');
    });
  });

  describe('normalizeVoucherUpdateFormDto', () => {
    it('defaults omitted relation arrays to empty arrays', () => {
      expect(normalizeVoucherUpdateFormDto({ code_voucher: 'ABC' })).toEqual({
        code_voucher: 'ABC',
        courseIds: [],
        allowed_user_ids: [],
      });
    });
  });
});
