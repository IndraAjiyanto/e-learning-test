import { Category } from 'src/entities/category.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';

export const PROGRAM_PROFILE_SECTIONS = [
  'uiux',
  'presentation',
  'assignment',
  'quiz',
  'course-portfolio',
  'portfolio-guide',
  'logbook',
  'certificate',
  'group-class',
  'quiz-start',
  'detail-program',
] as const;

export interface UserFilterQueryInput {
  search?: string;
  role?: string;
  status?: string;
  page?: string;
  limit?: string;
}

export interface NormalizedUserFilterPagination {
  search?: string;
  role?: string;
  status?: string;
  currentPage: number;
  itemsPerPage: number;
}

export function extractUploadedImageUrl(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') {
    return undefined;
  }
  const uploadedUrls = (body as { uploadedImageUrls?: unknown })
    .uploadedImageUrls;
  if (!Array.isArray(uploadedUrls)) {
    return undefined;
  }
  const first: unknown = uploadedUrls[0];
  return typeof first === 'string' && first.length > 0 ? first : undefined;
}

export function extractUserErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function buildCreateUserErrorPayload(error: unknown): {
  success: false;
  message: string;
  field?: 'email' | 'username';
} {
  const message = extractUserErrorMessage(error, 'Failed to create user');
  const normalizedMessage = message.toLowerCase();
  const field = normalizedMessage.includes('email')
    ? 'email'
    : normalizedMessage.includes('username')
      ? 'username'
      : undefined;

  return {
    success: false,
    message,
    field,
  };
}

export function coerceBooleanFlag(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  return `${String(value)}` === 'true';
}

export function clampUserFilterPagination(
  query: UserFilterQueryInput,
  defaultLimit = 5,
): NormalizedUserFilterPagination {
  const parsedPage = parseInt(query.page || '1', 10);
  const parsedLimit = parseInt(query.limit || String(defaultLimit), 10);
  const currentPage = Math.max(1, parsedPage || 1);
  const itemsPerPage = Math.min(100, Math.max(1, parsedLimit || defaultLimit));

  return {
    search: query.search || undefined,
    role: query.role || undefined,
    status: query.status || undefined,
    currentPage,
    itemsPerPage,
  };
}

export function resolveProfileRedirectUrl(
  user?: { role?: string } | null,
  tab: 'profile' | 'password' = 'profile',
): string {
  return user?.role === 'user' ? `/users/profile?tab=${tab}` : '/users/profile';
}

export function dedupeCourseCategories(courses: Course[]): Category[] {
  return [
    ...new Map(
      courses
        .filter((course): course is Course & { category: Category } =>
          Boolean(course?.category),
        )
        .map((course) => [course.category.id, course.category]),
    ).values(),
  ];
}

export function dedupeCourseTypes(courses: Course[]): CourseType[] {
  return [
    ...new Map(
      courses
        .filter((course): course is Course & { courseType: CourseType } =>
          Boolean(course?.courseType),
        )
        .map((course) => [course.courseType.id, course.courseType]),
    ).values(),
  ];
}
