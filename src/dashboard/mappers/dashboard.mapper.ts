import { Category } from 'src/entities/category.entity';
import { Gallery } from 'src/entities/gallery.entity';
import { PaginatedResponse, PaginationParams } from '../dashboard.types';

export function parsePaginationParams(
  page?: string | number,
  limit?: string | number,
  defaultLimit = 6,
  maxLimit = 50,
): PaginationParams {
  const rawPage =
    typeof page === 'number' ? page : parseInt(page || '1', 10) || 1;
  const rawLimit =
    typeof limit === 'number'
      ? limit
      : parseInt(limit || String(defaultLimit), 10) || defaultLimit;

  return {
    page: Math.max(1, rawPage),
    limit: Math.min(maxLimit, Math.max(1, rawLimit)),
  };
}

// Daftar putih, bukan `status === 'true'`: query string selalu berupa teks,
// dan 'false' yang lolos ke where akan terbaca sebagai selesai. Nilai lain
// diabaikan supaya filter status tidak bisa mengunci listing publik, yang
// memang tidak punya baris user_courses untuk disaring.
export function parseCourseStatusFilter(
  status?: string,
): 'done' | 'ongoing' | undefined {
  return status === 'done' || status === 'ongoing' ? status : undefined;
}

export function parseAlumniPopupLimit(limit?: string): number {
  const parsed = Number.parseInt(limit || '', 10);
  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), 20) : 8;
}

export function normalizeCourseMethod(method?: string): string | undefined {
  if (!method) return undefined;
  return method === 'hybird' ? 'hybrid' : method;
}

export function normalizeOptionalString(value?: string): string | undefined {
  return value || undefined;
}

export function normalizeOptionalNullableString(value?: string): string | null {
  return value || null;
}

export function buildPaginatedResponse<T>(
  data: T[],
  total: number,
  currentPage: number,
  limit: number,
): PaginatedResponse<T> {
  return {
    data,
    totalItems: total,
    totalPages: Math.ceil(total / limit),
    currentPage,
  };
}

export function resolveDashboardRoleRedirect(
  role?: string | null,
): string | null {
  if (role === 'super_admin') {
    return '/information';
  }
  if (role === 'admin') {
    return '/program';
  }
  return null;
}

// Di halaman home, section gallery tidak menampilkan gallery dari category program 'Free Program'
export function filterHomeGallery(gallery: Gallery[]): Gallery[] {
  return gallery.filter(
    (item) =>
      item.category?.type !== 'Free Program' &&
      item.category?.type?.toLowerCase() !== 'free program' &&
      item.category?.name?.toLowerCase() !== 'free program',
  );
}

export function filterAlumniCategories(categories: Category[]): Category[] {
  return categories.filter((c) => c.type !== 'Free Program');
}
