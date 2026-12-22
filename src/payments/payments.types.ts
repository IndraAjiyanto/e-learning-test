import { Payment } from 'src/entities/payment.entity';
import { Invoice } from 'src/entities/invoice.entity';
import { InstallmentPayment } from 'src/entities/installment-payment.entity';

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
