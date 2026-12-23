import { Course } from 'src/entities/course.entity';
import { InstallmentPayment } from 'src/entities/installment-payment.entity';
import { Invoice } from 'src/entities/invoice.entity';
import { CURRENT_STATUS_OPTIONS, Payment } from 'src/entities/payment.entity';
import {
  REFERAL_SOURCES,
  getReferalSourceI18nOptions,
} from 'src/entities/types/referal-source';

export interface PaymentFormData {
  user_fullname?: string;
  user_email?: string;
  user_no?: string;
  no?: string;
  current_status?: string;
  referal_source?: string | null;
  attend_program?: boolean | string;
}

export type XenditOrderResult =
  | { process: 'approved' | 'process'; payment: Payment; invoice: Invoice }
  | Payment;

export type MonthlyInstallmentResult =
  | { blocked: true; existingInvoiceUrl: string; message: string }
  | InstallmentPayment;

export interface InstallmentPricing {
  totalOriginal: number;
  totalDiscount: number;
  downPayment: {
    originalAmount: number;
    discountAmount: number;
    amount: number;
  };
  monthly: Array<{
    month: number;
    originalAmount: number;
    discountAmount: number;
    amount: number;
  }>;
}

export interface EffectivePaymentSettings {
  manual_enabled: boolean;
  gateway_enabled: boolean;
  gateway_hidden_because_key_missing: boolean;
}

export interface PaymentSettingsPatchInput {
  manualEnabled?: boolean;
  manual_enabled?: boolean;
  gatewayEnabled?: boolean;
  gateway_enabled?: boolean;
}

export interface ApiCheckoutFormDataInput {
  fullName?: string;
  email?: string;
  whatsappNumber?: string;
  source?: string;
  currentStatus?: string;
}

export interface ApiCreatePaymentInput {
  courseId?: string;
  paymentMethod?: string;
  promoCode?: string;
  formData?: ApiCheckoutFormDataInput;
}

export interface ApiInstallmentMonthInput {
  paymentId?: string;
  month?: number;
}

export interface PaymentFormSelectOptions {
  referalSourceOptions: typeof REFERAL_SOURCES;
  currentStatusOptions: typeof CURRENT_STATUS_OPTIONS;
  referalSourceI18nOptions: ReturnType<typeof getReferalSourceI18nOptions>;
}

export type PaymentSuccessPageResult =
  | {
      action: 'redirect_installment';
      redirectUrl: string;
    }
  | {
      action: 'not_found';
      redirectUrl: string;
    }
  | {
      action: 'render';
      viewData: {
        layout: 'main';
        title: string;
        order: Payment;
        course: Course;
        autoStep: number;
      } & PaymentFormSelectOptions;
    };

export interface PaymentFailedViewData {
  layout: 'main';
  title: string;
  order: Payment | null;
}

export type DirectXenditPaymentResult =
  | { status: 'approved'; redirectUrl: string }
  | { status: 'missing_invoice_url'; redirectUrl: string }
  | { status: 'redirect_invoice'; redirectUrl: string };

export type ManualPaymentSubmissionResult =
  | { ok: true; redirectUrl: string }
  | {
      ok: false;
      reason:
        | 'method_inactive'
        | 'invalid_phone'
        | 'duplicate_payment'
        | 'invalid_payment_data'
        | 'error';
      redirectUrl: string;
      message?: string;
    };

export type ManualReuploadSubmissionResult =
  | { ok: true; redirectUrl: string }
  | {
      ok: false;
      reason: 'method_inactive' | 'error';
      redirectUrl: string;
      message?: string;
    };

export type ManualInstallmentMonthSubmissionResult =
  | { ok: true; redirectUrl: string }
  | {
      ok: false;
      reason: 'method_inactive' | 'error';
      redirectUrl: string;
      message?: string;
    };

export type ReviewManualInstallmentResult =
  | {
      ok: true;
      approved: boolean;
      month: number;
      redirectUrl: string;
    }
  | {
      ok: false;
      reason: 'not_found' | 'locked' | 'unknown_status' | 'error';
      redirectUrl: string;
      proses?: string;
      message?: string;
    };

export type RegistrationPageResult =
  | {
      action: 'already_approved';
      redirectUrl: string;
    }
  | {
      action: 'already_processing';
      redirectUrl: string;
    }
  | {
      action: 'course_full';
      redirectUrl: string;
    }
  | {
      action: 'render';
      viewData: {
        course: Course;
        paymentSettings: EffectivePaymentSettings;
        paymentMethod: 'Installment' | 'Full Payment';
      } & PaymentFormSelectOptions;
    };

export interface AdminPaymentsOverviewData {
  payment: Payment[];
  installments: Payment[];
}

export type ReviewMainPaymentResult =
  | {
      ok: true;
      status: 'approved' | 'rejected';
      courseId: string;
    }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'incomplete_data'
        | 'locked'
        | 'unknown_status'
        | 'quota_full'
        | 'error';
      courseId?: string | null;
      proses?: string;
      quota?: number;
      message?: string;
    };

export type UpdatePaymentSettingsResult =
  | {
      ok: true;
      message: string;
      data: EffectivePaymentSettings;
    }
  | {
      ok: false;
      message: string;
    };

export type ApiGatewayRedirectResult =
  | {
      ok: true;
      redirect_url: string;
      message: string;
    }
  | {
      ok: false;
      message: string;
    };
