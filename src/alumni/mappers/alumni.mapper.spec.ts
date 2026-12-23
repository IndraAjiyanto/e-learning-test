import { BadRequestException } from '@nestjs/common';
import { Alumni } from 'src/entities/alumni.entity';
import {
  buildAlumniPaginatedResponse,
  clampAlumniPagination,
  extractAlumniErrorMessage,
  extractUploadedProfileUrl,
  parseAlumniFilterQuery,
  resolveAlumniRating,
} from './alumni.mapper';

describe('alumni.mapper', () => {
  describe('resolveAlumniRating', () => {
    it('defaults to "5" when empty', () => {
      expect(resolveAlumniRating(undefined)).toBe('5');
      expect(resolveAlumniRating(null)).toBe('5');
      expect(resolveAlumniRating('')).toBe('5');
    });

    it('normalizes valid string and numeric ratings', () => {
      expect(resolveAlumniRating('4')).toBe('4');
      expect(resolveAlumniRating(' 3 ')).toBe('3');
      expect(resolveAlumniRating(1)).toBe('1');
      expect(resolveAlumniRating(5)).toBe('5');
    });

    it('throws BadRequestException for invalid ratings', () => {
      expect(() => resolveAlumniRating('6')).toThrow(BadRequestException);
      expect(() => resolveAlumniRating('0')).toThrow(BadRequestException);
      expect(() => resolveAlumniRating('abc')).toThrow(BadRequestException);
      expect(() => resolveAlumniRating({})).toThrow(BadRequestException);
    });
  });

  describe('extractUploadedProfileUrl', () => {
    it('returns the first uploaded image URL or empty string', () => {
      expect(
        extractUploadedProfileUrl({ uploadedImageUrls: ['/uploads/a.png'] }),
      ).toBe('/uploads/a.png');
      expect(extractUploadedProfileUrl({ uploadedImageUrls: [] })).toBe('');
      expect(extractUploadedProfileUrl(undefined)).toBe('');
      expect(extractUploadedProfileUrl(null)).toBe('');
    });
  });

  describe('clampAlumniPagination', () => {
    it('uses defaults for missing or invalid values', () => {
      expect(clampAlumniPagination(undefined, undefined)).toEqual({
        page: 1,
        limit: 6,
      });
      expect(clampAlumniPagination('0', '-3')).toEqual({
        page: 1,
        limit: 1,
      });
      expect(clampAlumniPagination('abc', '999')).toEqual({
        page: 1,
        limit: 50,
      });
    });

    it('parses valid string and numeric pagination values', () => {
      expect(clampAlumniPagination('2', '12')).toEqual({ page: 2, limit: 12 });
      expect(clampAlumniPagination(3, 25)).toEqual({ page: 3, limit: 25 });
    });
  });

  describe('parseAlumniFilterQuery', () => {
    it('extracts only string filter params and clamps pagination', () => {
      expect(
        parseAlumniFilterQuery({
          category_id: 'cat-1',
          course_id: ['invalid'],
          search: 'budi',
          page: '2',
          limit: '100',
        }),
      ).toEqual({
        categoryId: 'cat-1',
        courseId: undefined,
        search: 'budi',
        page: 2,
        limit: 50,
      });
    });

    it('handles missing query object', () => {
      expect(parseAlumniFilterQuery()).toEqual({
        categoryId: undefined,
        courseId: undefined,
        search: undefined,
        page: 1,
        limit: 6,
      });
    });
  });

  describe('buildAlumniPaginatedResponse', () => {
    it('maps filter result to API response format', () => {
      const items = [{ id: 'a1' } as Alumni];
      expect(
        buildAlumniPaginatedResponse({
          data: items,
          total: 12,
          page: 2,
          limit: 6,
          totalPages: 2,
        }),
      ).toEqual({
        data: items,
        totalItems: 12,
        totalPages: 2,
        currentPage: 2,
      });
    });
  });

  describe('extractAlumniErrorMessage', () => {
    it('returns Error message when present, otherwise fallback', () => {
      expect(extractAlumniErrorMessage(new Error('Boom'), 'Fallback')).toBe(
        'Boom',
      );
      expect(extractAlumniErrorMessage(new Error(''), 'Fallback')).toBe(
        'Fallback',
      );
      expect(extractAlumniErrorMessage('non-error', 'Fallback')).toBe(
        'Fallback',
      );
    });
  });
});
