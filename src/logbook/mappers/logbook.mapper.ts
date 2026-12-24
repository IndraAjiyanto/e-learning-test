import { capabilitiesForCourse } from 'src/courses/program-type';
import { Course } from 'src/entities/course.entity';
import { ProcessStatus } from 'src/entities/types/process-status';
import { CreateLogbookDto } from '../dto/create-logbook.dto';
import {
  LogbookActor,
  LogbookAudience,
  LogbookRedirectSession,
  LogbookUploadBody,
} from '../logbook.types';

export const LOGBOOK_DISABLED_REDIRECT_URL = '/users/profile';

/**
 * Apakah program yang menaungi sesi memakai logbook. Sesi yang tidak
 * ditemukan dievaluasi sebagai `capabilitiesForCourse(null)`.
 */
export function isLogbookEnabledForSession(
  session?: { weeks?: { course?: Course | null } | null } | null,
): boolean {
  return capabilitiesForCourse(session?.weeks?.course ?? null).logbookEnabled;
}

export function isLogbookAdminRole(role?: string | null): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function resolveLogbookAudience(role?: string | null): LogbookAudience {
  if (isLogbookAdminRole(role)) return 'admin';
  if (role === 'user') return 'user';
  return null;
}

export function buildLogbookSessionUrl(sessionId: string): string {
  return `/session/${sessionId}`;
}

export function buildLogbookMyProgramUrl(
  userId: string,
  courseId: string,
): string {
  return `/program/myProgram/${userId}?courseId=${courseId}`;
}

/**
 * URL redirect setelah create/update logbook. Relasi `weeks.course` hanya
 * dibaca untuk peserta, sama seperti controller sebelum refactor.
 */
export function resolveLogbookRedirectUrl(
  actor: LogbookActor | null | undefined,
  session: LogbookRedirectSession,
): string | null {
  const audience = resolveLogbookAudience(actor?.role);
  if (audience === 'admin') {
    return buildLogbookSessionUrl(session.id);
  }
  if (audience === 'user' && actor) {
    return buildLogbookMyProgramUrl(actor.id, session.weeks.course.id);
  }
  return null;
}

export function extractUploadedDocumentationUrl(
  body?: LogbookUploadBody | null,
): string | null {
  return body?.uploadedImageUrls?.[0] ?? null;
}

/**
 * Peserta selalu membuat logbook atas namanya sendiri dengan status
 * `process`; admin/super_admin langsung `approved` untuk user pilihan form.
 */
export function buildCreateLogbookPayload(
  dto: CreateLogbookDto,
  sessionId: string,
  actor: LogbookActor | null | undefined,
  documentation: string | null,
): CreateLogbookDto {
  const payload: CreateLogbookDto = { ...dto, documentation };
  if (actor?.role === 'user') {
    payload.userId = actor.id;
    payload.process = 'process';
  } else if (isLogbookAdminRole(actor?.role)) {
    payload.process = 'approved';
  }
  payload.sessionId = sessionId;
  return payload;
}

export function isLogbookStatusLocked(process?: ProcessStatus | null): boolean {
  return process === 'approved' || process === 'rejected';
}

export function extractLogbookErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

/** Ringkasan error untuk log server (prioritas `response` dari HttpException). */
export function formatLogbookErrorForLog(error: unknown): string {
  const response = (error as { response?: unknown } | null)?.response;
  if (response !== undefined && response !== null) {
    if (typeof response === 'string') return response;
    try {
      return JSON.stringify(response);
    } catch {
      return '[unserializable error response]';
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return String(error);
}
