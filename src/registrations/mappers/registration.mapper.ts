import { normalizePhone08 } from 'src/common/helpers/wa.helper';
import { Registration } from 'src/entities/registration.entity';
import { CreateRegistrationsDto } from '../dto/create-registrations.dto';
import { UpdateRegistrationsDto } from '../dto/update-registrations.dto';
import {
  RegistrationSubmitBody,
  RegistrationTargetProcess,
} from '../registrations.types';

export const INVALID_REGISTRATION_PHONE_MESSAGE =
  'Nomor WhatsApp tidak valid. Gunakan format diawali 08, 628, atau +628 dengan panjang minimal 10 digit.';

export const REGISTRATION_HISTORY_REDIRECT_URL =
  '/users/profile?tab=history-payment#pendaftaran';

export const REGISTRATION_DASHBOARD_REDIRECT_URL =
  '/users/profile?tab=dashboard';

export const REGISTRATION_FALLBACK_REDIRECT_URL = '/program';

export function extractUploadedRegistrationFile(
  body?: RegistrationSubmitBody,
): string {
  return body?.uploadedImageUrls?.[0] || '';
}

export function extractRawRegistrationPhone(
  body?: RegistrationSubmitBody,
  dto?: Partial<CreateRegistrationsDto>,
): string {
  return (body?.user_no || dto?.user_no || '').trim();
}

export function buildRegistrationCreatePayload(
  userId: string,
  courseId: string,
  dto: CreateRegistrationsDto,
  body?: RegistrationSubmitBody,
): CreateRegistrationsDto {
  const rawUserNo = extractRawRegistrationPhone(body, dto);
  const uploadedFile = extractUploadedRegistrationFile(body);

  return {
    ...dto,
    file: uploadedFile,
    courseId,
    userId,
    process: 'approved',
    user_fullname: body?.user_fullname || '',
    user_email: body?.user_email || '',
    user_no: normalizePhone08(rawUserNo),
    current_status: body?.current_status || '',
    referal_source: body?.referal_source || '',
    attend_program:
      body?.attend_program === 'true' || body?.attend_program === true,
  };
}

export function resolveTargetProcessStatus(
  processStatus: string,
): RegistrationTargetProcess | null {
  if (processStatus === 'approved' || processStatus === 'acc') {
    return 'approved';
  }
  if (processStatus === 'rejected') {
    return 'rejected';
  }
  return null;
}

export function buildRegistrationProcessUpdatePayload(
  registration: Pick<Registration, 'file' | 'user' | 'course'>,
  dto: UpdateRegistrationsDto,
  targetStatus: RegistrationTargetProcess,
): UpdateRegistrationsDto {
  const payload: UpdateRegistrationsDto = {
    ...dto,
    file: registration.file,
    process: targetStatus,
  };

  if (registration.user?.id) {
    payload.userId = registration.user.id;
  }
  if (registration.course?.id) {
    payload.courseId = registration.course.id;
  }

  return payload;
}

export function buildAdminProgramDetailUrl(courseId?: string | null): string {
  return `/program/detail/program/admin/${courseId || ''}`;
}

export function buildQuotaFullMessage(quota: number): string {
  return `Program sudah mencapai kapasitas maksimal (${quota} siswa). Pendaftaran tidak dapat disetujui.`;
}

export function resolveNormalizedStudentPhone(
  dtoPhone?: string | null,
  biodataPhone?: string | null,
): string | undefined {
  if (dtoPhone) {
    return normalizePhone08(dtoPhone);
  }
  if (biodataPhone) {
    return normalizePhone08(biodataPhone);
  }
  return undefined;
}

export function resolveStudentDisplayName(
  dtoFullName?: string | null,
  biodataFullName?: string | null,
  username?: string | null,
): string {
  return dtoFullName || biodataFullName || username || '';
}

export function extractRegistrationErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string' &&
    (error as { message: string }).message.trim().length > 0
  ) {
    return (error as { message: string }).message;
  }
  return fallback;
}
