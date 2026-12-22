import { Category } from 'src/entities/category.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import {
  buildCreateUserErrorPayload,
  clampUserFilterPagination,
  coerceBooleanFlag,
  dedupeCourseCategories,
  dedupeCourseTypes,
  extractUploadedImageUrl,
  extractUserErrorMessage,
  resolveProfileRedirectUrl,
} from './user.mapper';

describe('user.mapper', () => {
  describe('extractUploadedImageUrl', () => {
    it('extracts first non-empty string URL from uploadedImageUrls', () => {
      expect(
        extractUploadedImageUrl({
          uploadedImageUrls: ['/asset/profile_user/1.png'],
        }),
      ).toBe('/asset/profile_user/1.png');
    });

    it('returns undefined when uploadedImageUrls is missing or empty', () => {
      expect(extractUploadedImageUrl(null)).toBeUndefined();
      expect(extractUploadedImageUrl({})).toBeUndefined();
      expect(
        extractUploadedImageUrl({ uploadedImageUrls: [] }),
      ).toBeUndefined();
      expect(
        extractUploadedImageUrl({ uploadedImageUrls: [''] }),
      ).toBeUndefined();
    });
  });

  describe('extractUserErrorMessage & buildCreateUserErrorPayload', () => {
    it('extracts Error message or returns fallback', () => {
      expect(extractUserErrorMessage(new Error('Boom'), 'Fallback')).toBe(
        'Boom',
      );
      expect(extractUserErrorMessage('raw', 'Fallback')).toBe('Fallback');
    });

    it('detects email and username fields from error messages', () => {
      expect(
        buildCreateUserErrorPayload(new Error('Email sudah terdaftar.')),
      ).toEqual({
        success: false,
        message: 'Email sudah terdaftar.',
        field: 'email',
      });
      expect(
        buildCreateUserErrorPayload(new Error('Username sudah digunakan.')),
      ).toEqual({
        success: false,
        message: 'Username sudah digunakan.',
        field: 'username',
      });
      expect(buildCreateUserErrorPayload(new Error('Database down'))).toEqual({
        success: false,
        message: 'Database down',
        field: undefined,
      });
    });
  });

  describe('coerceBooleanFlag', () => {
    it('coerces multipart string flags safely without treating "false" as truthy', () => {
      expect(coerceBooleanFlag(true)).toBe(true);
      expect(coerceBooleanFlag(false)).toBe(false);
      expect(coerceBooleanFlag('true')).toBe(true);
      expect(coerceBooleanFlag('false')).toBe(false);
    });
  });

  describe('clampUserFilterPagination', () => {
    it('clamps page >= 1 and limit within 1..100 with default limit 5', () => {
      expect(
        clampUserFilterPagination({ page: '-3', limit: '500', search: '' }),
      ).toEqual({
        search: undefined,
        role: undefined,
        status: undefined,
        currentPage: 1,
        itemsPerPage: 100,
      });

      expect(clampUserFilterPagination({})).toEqual({
        search: undefined,
        role: undefined,
        status: undefined,
        currentPage: 1,
        itemsPerPage: 5,
      });
    });
  });

  describe('resolveProfileRedirectUrl', () => {
    it('appends tab query for student users and omits it for admin/super_admin', () => {
      expect(resolveProfileRedirectUrl({ role: 'user' }, 'profile')).toBe(
        '/users/profile?tab=profile',
      );
      expect(resolveProfileRedirectUrl({ role: 'user' }, 'password')).toBe(
        '/users/profile?tab=password',
      );
      expect(resolveProfileRedirectUrl({ role: 'admin' }, 'password')).toBe(
        '/users/profile',
      );
    });
  });

  describe('dedupeCourseCategories & dedupeCourseTypes', () => {
    it('deduplicates categories and courseTypes by id preserving first-seen order', () => {
      const catA = { id: 'cat-a', name: 'Web' } as Category;
      const catB = { id: 'cat-b', name: 'AI' } as Category;
      const type1 = { id: 'type-1', nameClassesType: 'Bootcamp' } as CourseType;
      const courses = [
        { id: 'c1', category: catA, courseType: type1 },
        { id: 'c2', category: catA, courseType: type1 },
        { id: 'c3', category: catB },
      ] as unknown as Course[];

      expect(dedupeCourseCategories(courses)).toEqual([catA, catB]);
      expect(dedupeCourseTypes(courses)).toEqual([type1]);
    });
  });
});
