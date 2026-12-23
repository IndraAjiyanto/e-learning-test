import { Category } from 'src/entities/category.entity';
import { Gallery } from 'src/entities/gallery.entity';
import {
  buildPaginatedResponse,
  filterAlumniCategories,
  filterHomeGallery,
  normalizeCourseMethod,
  normalizeOptionalNullableString,
  normalizeOptionalString,
  parseAlumniPopupLimit,
  parseCourseStatusFilter,
  parsePaginationParams,
  resolveDashboardRoleRedirect,
} from './dashboard.mapper';

describe('dashboard.mapper', () => {
  describe('parsePaginationParams', () => {
    it('uses defaults when values are missing or invalid', () => {
      expect(parsePaginationParams(undefined, undefined)).toEqual({
        page: 1,
        limit: 6,
      });
      expect(parsePaginationParams('abc', 'xyz')).toEqual({
        page: 1,
        limit: 6,
      });
    });

    it('clamps page and limit to valid bounds', () => {
      expect(parsePaginationParams('-3', '-5')).toEqual({ page: 1, limit: 1 });
      expect(parsePaginationParams('0', '0')).toEqual({ page: 1, limit: 6 });
      expect(parsePaginationParams('2', '100')).toEqual({ page: 2, limit: 50 });
      expect(parsePaginationParams(3, 12)).toEqual({ page: 3, limit: 12 });
    });
  });

  describe('parseCourseStatusFilter', () => {
    it('accepts only done and ongoing', () => {
      expect(parseCourseStatusFilter('done')).toBe('done');
      expect(parseCourseStatusFilter('ongoing')).toBe('ongoing');
      expect(parseCourseStatusFilter('true')).toBeUndefined();
      expect(parseCourseStatusFilter('false')).toBeUndefined();
      expect(parseCourseStatusFilter(undefined)).toBeUndefined();
    });
  });

  describe('parseAlumniPopupLimit', () => {
    it('defaults to 8 and clamps to [1, 20]', () => {
      expect(parseAlumniPopupLimit(undefined)).toBe(8);
      expect(parseAlumniPopupLimit('not-a-number')).toBe(8);
      expect(parseAlumniPopupLimit('0')).toBe(1);
      expect(parseAlumniPopupLimit('-5')).toBe(1);
      expect(parseAlumniPopupLimit('99')).toBe(20);
      expect(parseAlumniPopupLimit('12')).toBe(12);
    });
  });

  describe('normalizeCourseMethod', () => {
    it('fixes the legacy hybird typo and leaves other values unchanged', () => {
      expect(normalizeCourseMethod('hybird')).toBe('hybrid');
      expect(normalizeCourseMethod('online')).toBe('online');
      expect(normalizeCourseMethod(undefined)).toBeUndefined();
      expect(normalizeCourseMethod('')).toBeUndefined();
    });
  });

  describe('optional string normalizers', () => {
    it('normalizes empty strings to undefined or null', () => {
      expect(normalizeOptionalString('')).toBeUndefined();
      expect(normalizeOptionalString('abc')).toBe('abc');
      expect(normalizeOptionalNullableString('')).toBeNull();
      expect(normalizeOptionalNullableString('abc')).toBe('abc');
    });
  });

  describe('buildPaginatedResponse', () => {
    it('computes totalPages and keeps metadata intact', () => {
      expect(buildPaginatedResponse(['a', 'b'], 13, 2, 6)).toEqual({
        data: ['a', 'b'],
        totalItems: 13,
        totalPages: 3,
        currentPage: 2,
      });
    });
  });

  describe('resolveDashboardRoleRedirect', () => {
    it('redirects super_admin and admin only', () => {
      expect(resolveDashboardRoleRedirect('super_admin')).toBe('/information');
      expect(resolveDashboardRoleRedirect('admin')).toBe('/program');
      expect(resolveDashboardRoleRedirect('user')).toBeNull();
      expect(resolveDashboardRoleRedirect(undefined)).toBeNull();
      expect(resolveDashboardRoleRedirect(null)).toBeNull();
    });
  });

  describe('filterHomeGallery', () => {
    it('excludes Free Program items by type or name case-insensitively', () => {
      const items = [
        { id: '1', category: { type: 'Paid Program', name: 'Bootcamp' } },
        { id: '2', category: { type: 'Free Program', name: 'Other' } },
        { id: '3', category: { type: 'free program', name: 'Other' } },
        {
          id: '4',
          category: { type: 'Special Program', name: 'free program' },
        },
        { id: '5', category: null },
      ] as unknown as Gallery[];

      expect(filterHomeGallery(items).map((item) => item.id)).toEqual([
        '1',
        '5',
      ]);
    });
  });

  describe('filterAlumniCategories', () => {
    it('excludes categories with exact type Free Program', () => {
      const categories = [
        { id: '1', type: 'Paid Program' },
        { id: '2', type: 'Free Program' },
        { id: '3', type: 'free program' },
      ] as unknown as Category[];

      expect(filterAlumniCategories(categories).map((item) => item.id)).toEqual(
        ['1', '3'],
      );
    });
  });
});
