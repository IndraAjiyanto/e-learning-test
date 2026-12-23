import {
  isValidIndonesianPhone,
  normalizePhone08,
} from 'src/common/helpers/wa.helper';
import { Course } from 'src/entities/course.entity';
import {
  CURRENT_STATUS_OPTIONS,
  Payment,
  currentStatus,
} from 'src/entities/payment.entity';
import {
  REFERAL_SOURCES,
  getReferalSourceI18nOptions,
  isReferalSource,
} from 'src/entities/types/referal-source';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import {
  ApiCheckoutFormDataInput,
  PaymentFormData,
  PaymentFormSelectOptions,
} from '../payments.types';

export type ManualInstallmentApplicant = Partial<
  Pick<
    Payment,
    | 'referalSource'
    | 'current_status'
    | 'user_fullname'
    | 'user_email'
    | 'user_no'
  >
>;

export function extractUploadedImageUrl(body: unknown): string {
  if (!body || typeof body !== 'object') {
    return '';
  }
  const uploadedUrls = (body as { uploadedImageUrls?: unknown })
    .uploadedImageUrls;
  if (!Array.isArray(uploadedUrls)) {
    return '';
  }
  const first: unknown = uploadedUrls[0];
  return typeof first === 'string' ? first : '';
}

export function extractPaymentErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function isXenditBackedPayment(payment?: Payment | null): boolean {
  return Boolean(
    payment &&
    (payment.invoice?.xendit_invoice_id ||
      payment.invoice?.xendit_invoice_url ||
      payment.invoice?.xendit_payment_channel),
  );
}

export function isManualBackedPayment(payment?: Payment | null): boolean {
  return Boolean(
    payment &&
    !payment.invoice?.xendit_invoice_id &&
    !payment.invoice?.xendit_invoice_url &&
    !payment.invoice?.xendit_payment_channel,
  );
}

export function buildPaymentFormSelectOptions(): PaymentFormSelectOptions {
  return {
    referalSourceOptions: REFERAL_SOURCES,
    currentStatusOptions: CURRENT_STATUS_OPTIONS,
    referalSourceI18nOptions: getReferalSourceI18nOptions(),
  };
}

export function resolveRegistrationPaymentMethod(
  course: Course,
  requestedMethod?: string,
): 'Installment' | 'Full Payment' {
  const firstInstallment = course.installments?.[0];
  const hasInstallmentPlan =
    Boolean(firstInstallment) && Number(firstInstallment.downPayment) > 0;
  const wantsInstallment =
    String(requestedMethod ?? '').toLowerCase() === 'installment';

  return wantsInstallment && hasInstallmentPlan
    ? 'Installment'
    : 'Full Payment';
}

export function buildManualPaymentDto(params: {
  userId: string;
  courseId: string;
  body: Record<string, unknown>;
  uploadedFile: string;
  invoicePrefix: 'MANF' | 'MAND';
  installmentId?: string;
  baseDto?: CreatePaymentDto;
}): { validPhone: true; dto: CreatePaymentDto } | { validPhone: false } {
  const {
    userId,
    courseId,
    body,
    uploadedFile,
    invoicePrefix,
    installmentId,
    baseDto,
  } = params;

  const rawWa =
    typeof body.whatsappNumber === 'string' ? body.whatsappNumber.trim() : '';
  if (rawWa && !isValidIndonesianPhone(rawWa)) {
    return { validPhone: false };
  }

  const dto = baseDto
    ? Object.assign(new CreatePaymentDto(), baseDto)
    : new CreatePaymentDto();

  if (installmentId !== undefined) {
    dto.installmentId = installmentId;
  }
  dto.file = uploadedFile;
  dto.courseId = courseId;
  dto.userId = userId;
  dto.process = 'process';

  if (invoicePrefix === 'MANF' || !dto.no) {
    dto.no = `${invoicePrefix}-${Date.now()}`;
  }

  const formSource = typeof body.source === 'string' ? body.source : '';
  dto.referalSource = isReferalSource(formSource) ? formSource : 'Other';
  dto.user_fullname = typeof body.fullName === 'string' ? body.fullName : '';
  dto.user_email = typeof body.email === 'string' ? body.email : '';
  dto.user_no = rawWa ? normalizePhone08(rawWa) : '';

  const formCurrentStatus = body.currentStatus;
  if (
    typeof formCurrentStatus === 'string' &&
    CURRENT_STATUS_OPTIONS.includes(formCurrentStatus as currentStatus)
  ) {
    dto.current_status = formCurrentStatus as currentStatus;
  }

  dto.promoCode =
    typeof body.promoCode === 'string' && body.promoCode.trim() !== ''
      ? body.promoCode.trim()
      : undefined;

  return { validPhone: true, dto };
}

export function extractManualInstallmentApplicant(
  body: Record<string, unknown>,
): ManualInstallmentApplicant {
  const formSource = typeof body.source === 'string' ? body.source : '';
  const formCurrentStatus = body.currentStatus;
  const nonEmpty = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

  const rawPhone = nonEmpty(body.whatsappNumber);

  return {
    referalSource: isReferalSource(formSource) ? formSource : undefined,
    current_status:
      typeof formCurrentStatus === 'string' &&
      CURRENT_STATUS_OPTIONS.includes(formCurrentStatus as currentStatus)
        ? (formCurrentStatus as currentStatus)
        : undefined,
    user_fullname: nonEmpty(body.fullName),
    user_email: nonEmpty(body.email),
    user_no: rawPhone ? normalizePhone08(rawPhone) : undefined,
  };
}

export function normalizeApiCheckoutFormData(
  formData?: ApiCheckoutFormDataInput,
): { validPhone: true; formatted?: PaymentFormData } | { validPhone: false } {
  if (!formData) {
    return { validPhone: true, formatted: undefined };
  }

  if (formData.whatsappNumber) {
    const rawWa = formData.whatsappNumber.trim();
    if (!isValidIndonesianPhone(rawWa)) {
      return { validPhone: false };
    }
  }

  return {
    validPhone: true,
    formatted: {
      user_fullname: formData.fullName,
      user_email: formData.email,
      user_no: formData.whatsappNumber
        ? normalizePhone08(formData.whatsappNumber.trim())
        : undefined,
      referal_source: isReferalSource(formData.source) ? formData.source : null,
      current_status: CURRENT_STATUS_OPTIONS.includes(
        formData.currentStatus as currentStatus,
      )
        ? formData.currentStatus
        : undefined,
    },
  };
}

export function resolveAdminInstallmentReturnUrl(
  courseId?: string | null,
): string {
  return courseId ? `/program/detail/program/admin/${courseId}` : '/program';
}

export function resolveAdminPaymentReturnUrl(
  referer: string | undefined,
  host: string | undefined,
  courseId?: string | null,
): string {
  if (referer) {
    try {
      const url = new URL(referer);
      if (url.host === host) {
        return `${url.pathname}${url.search}`;
      }
    } catch {
      // Abaikan referer tidak valid dan jatuh ke fallback detail program admin.
    }
  }
  return resolveAdminInstallmentReturnUrl(courseId);
}
