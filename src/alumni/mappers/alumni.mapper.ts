import { BadRequestException } from '@nestjs/common';
import { ALUMNI_RATINGS, AlumniRating } from 'src/entities/types/alumni-rating';
import {
  AlumniFilterQuery,
  AlumniFilterResult,
  AlumniPaginatedResponse,
  AlumniUploadBody,
  RawAlumniFilterQuery,
} from '../alumni.types';

export const DEFAULT_ALUMNI_RATING: AlumniRating = '5';
export const DEFAULT_ALUMNI_PAGE = 1;
export const DEFAULT_ALUMNI_LIMIT = 6;
export const MAX_ALUMNI_LIMIT = 50;

/**
 * Kolom `rating` bertipe enum di Postgres, jadi nilai dari form harus sudah
 * berupa string '1'..'5'. Tidak ada global ValidationPipe di main.ts sehingga
 * decorator pada DTO tidak aktif runtime — karena itu koersi dilakukan di sini.
 * Nilai kosong (form lama / data preseed) jatuh ke default 5.
 */
export function resolveAlumniRating(value: unknown): AlumniRating {
  if (value === undefined || value === null || value === '') {
    return DEFAULT_ALUMNI_RATING;
  }

  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new BadRequestException('Rating must be a number between 1 and 5');
  }

  const normalized = String(value).trim() as AlumniRating;
  if (!ALUMNI_RATINGS.includes(normalized)) {
    throw new BadRequestException('Rating must be a number between 1 and 5');
  }

  return normalized;
}

export function extractUploadedProfileUrl(
  body?: AlumniUploadBody | null,
): string {
  return body?.uploadedImageUrls?.[0] || '';
}

export function clampAlumniPagination(
  page?: unknown,
  limit?: unknown,
): { page: number; limit: number } {
  const parsedPage =
    typeof page === 'number'
      ? page
      : typeof page === 'string'
        ? parseInt(page || String(DEFAULT_ALUMNI_PAGE), 10)
        : DEFAULT_ALUMNI_PAGE;
  const parsedLimit =
    typeof limit === 'number'
      ? limit
      : typeof limit === 'string'
        ? parseInt(limit || String(DEFAULT_ALUMNI_LIMIT), 10)
        : DEFAULT_ALUMNI_LIMIT;

  return {
    page: Math.max(DEFAULT_ALUMNI_PAGE, parsedPage || DEFAULT_ALUMNI_PAGE),
    limit: Math.min(
      MAX_ALUMNI_LIMIT,
      Math.max(1, parsedLimit || DEFAULT_ALUMNI_LIMIT),
    ),
  };
}

export function parseAlumniFilterQuery(
  query: RawAlumniFilterQuery = {},
): AlumniFilterQuery {
  const { page, limit } = clampAlumniPagination(query.page, query.limit);

  return {
    categoryId:
      typeof query.category_id === 'string' ? query.category_id : undefined,
    courseId: typeof query.course_id === 'string' ? query.course_id : undefined,
    search: typeof query.search === 'string' ? query.search : undefined,
    page,
    limit,
  };
}

export function buildAlumniPaginatedResponse(
  result: AlumniFilterResult,
): AlumniPaginatedResponse {
  return {
    data: result.data,
    totalItems: result.total,
    totalPages: result.totalPages,
    currentPage: result.page,
  };
}

export function extractAlumniErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
