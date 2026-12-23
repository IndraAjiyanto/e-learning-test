import { BadRequestException } from '@nestjs/common';
import {
  buildOrderNumbers,
  extractCategoryErrorMessage,
  extractCategoryFiles,
  formatCategoryWhatsappContact,
  isJapanSpecialProgram,
  normalizeCategoryLangNames,
  normalizeCategoryName,
  parseCategoryIdList,
  parseCategoryOrderNo,
  parseCourseTypeIds,
  validateCategoryCaption,
  validateCategoryContact,
} from './category.mapper';

describe('category.mapper', () => {
  describe('extractCategoryFiles', () => {
    it('returns undefined fields when files map is missing', () => {
      expect(extractCategoryFiles(undefined)).toEqual({
        iconFile: undefined,
        heroFile: undefined,
      });
    });

    it('extracts first icon and hero file', () => {
      const iconFile = { originalname: 'icon.svg' } as Express.Multer.File;
      const heroFile = { originalname: 'hero.png' } as Express.Multer.File;
      expect(
        extractCategoryFiles({
          icon: [iconFile],
          hero_section_image: [heroFile],
        }),
      ).toEqual({ iconFile, heroFile });
    });
  });

  describe('parseCourseTypeIds', () => {
    it('parses trimmed array values', () => {
      expect(parseCourseTypeIds([' id-1 ', '', 'id-2'], true)).toEqual([
        'id-1',
        'id-2',
      ]);
    });

    it('parses single string value', () => {
      expect(parseCourseTypeIds(' id-1 ', true)).toEqual(['id-1']);
    });

    it('throws when required and empty', () => {
      expect(() => parseCourseTypeIds([], true)).toThrow(BadRequestException);
      expect(() => parseCourseTypeIds('   ', true)).toThrow(
        BadRequestException,
      );
    });

    it('returns empty array when optional', () => {
      expect(parseCourseTypeIds(undefined, false)).toEqual([]);
    });
  });

  describe('validateCategoryCaption', () => {
    it('skips validation when not required', () => {
      expect(() => validateCategoryCaption(undefined, false)).not.toThrow();
    });

    it('throws when missing or language entry is blank', () => {
      expect(() => validateCategoryCaption(null, true)).toThrow(
        'Caption is required.',
      );
      expect(() =>
        validateCategoryCaption(
          { id: 'Halo', en: '  ', ja: 'こんにちは' },
          true,
        ),
      ).toThrow('Caption (English) is required.');
    });

    it('passes when all languages are filled', () => {
      expect(() =>
        validateCategoryCaption(
          { id: 'Halo', en: 'Hi', ja: 'こんにちは' },
          true,
        ),
      ).not.toThrow();
    });
  });

  describe('validateCategoryContact', () => {
    it('validates phone characters when required', () => {
      expect(() => validateCategoryContact('', true)).toThrow(
        'Contact is required.',
      );
      expect(() => validateCategoryContact('0812-abc', true)).toThrow(
        'Contact must be a valid phone number.',
      );
      expect(() => validateCategoryContact('+62 812-3456', true)).not.toThrow();
    });
  });

  describe('parseCategoryOrderNo', () => {
    it('handles required vs optional empty values', () => {
      expect(() => parseCategoryOrderNo('', true)).toThrow(
        'Category order number is required.',
      );
      expect(parseCategoryOrderNo(undefined, false)).toBeUndefined();
    });

    it('coerces positive integer strings and rejects invalid numbers', () => {
      expect(parseCategoryOrderNo('3', true)).toBe(3);
      expect(() => parseCategoryOrderNo('0', true)).toThrow(
        'Category order number must be a positive integer.',
      );
      expect(() => parseCategoryOrderNo('1.5', true)).toThrow(
        'Category order number must be a positive integer.',
      );
    });
  });

  describe('normalizeCategoryName & normalizeCategoryLangNames', () => {
    it('collapses repeated spaces and rejects blank names', () => {
      expect(normalizeCategoryName('  Web   Dev  ', 'Empty')).toBe('Web Dev');
      expect(() => normalizeCategoryName('   ', 'Empty')).toThrow('Empty');
    });

    it('normalizes blank localized names to null', () => {
      const payload = { name_en: '  ', name_ja: ' ウェブ ' };
      normalizeCategoryLangNames(payload);
      expect(payload).toEqual({ name_en: null, name_ja: 'ウェブ' });
    });
  });

  describe('formatCategoryWhatsappContact & isJapanSpecialProgram', () => {
    it('replaces leading zero with 62', () => {
      expect(formatCategoryWhatsappContact('08123456789')).toBe('628123456789');
      expect(formatCategoryWhatsappContact('628123456789')).toBe(
        '628123456789',
      );
      expect(formatCategoryWhatsappContact(undefined)).toBe('');
    });

    it('detects Japan special programs', () => {
      expect(isJapanSpecialProgram('Program Japan')).toBe(true);
      expect(isJapanSpecialProgram('LPK')).toBe(true);
      expect(isJapanSpecialProgram('Bootcamp')).toBe(false);
    });
  });

  describe('buildOrderNumbers', () => {
    it('builds create slots (1..count+1) and edit slots (1..max(count,1))', () => {
      expect(buildOrderNumbers(0, true)).toEqual([1]);
      expect(buildOrderNumbers(3, true)).toEqual([1, 2, 3, 4]);
      expect(buildOrderNumbers(0, false)).toEqual([1]);
      expect(buildOrderNumbers(3, false)).toEqual([1, 2, 3]);
    });
  });

  describe('parseCategoryIdList', () => {
    it('parses arrays, JSON arrays, and comma-separated strings with deduplication', () => {
      expect(parseCategoryIdList(['a, b', 'b', 'c '])).toEqual(['a', 'b', 'c']);
      expect(parseCategoryIdList('["id-1","id-2,id-1"]')).toEqual([
        'id-1',
        'id-2',
      ]);
      expect(parseCategoryIdList('id-1, id-2 , id-1')).toEqual([
        'id-1',
        'id-2',
      ]);
      expect(parseCategoryIdList('')).toEqual([]);
      expect(parseCategoryIdList(null)).toEqual([]);
    });
  });

  describe('extractCategoryErrorMessage', () => {
    it('extracts Error or object messages with fallback', () => {
      expect(extractCategoryErrorMessage(new Error('boom'), 'fb')).toBe('boom');
      expect(extractCategoryErrorMessage({ message: 'bad' }, 'fb')).toBe('bad');
      expect(extractCategoryErrorMessage({}, 'fb')).toBe('fb');
    });
  });
});
