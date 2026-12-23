import { Course } from 'src/entities/course.entity';
import { Payment } from 'src/entities/payment.entity';
import {
  buildManualPaymentDto,
  extractManualInstallmentApplicant,
  extractUploadedImageUrl,
  isManualBackedPayment,
  isXenditBackedPayment,
  normalizeApiCheckoutFormData,
  resolveAdminPaymentReturnUrl,
  resolveRegistrationPaymentMethod,
} from './payment.mapper';

describe('payment.mapper', () => {
  describe('extractUploadedImageUrl', () => {
    it('extracts the first uploaded URL or returns empty string', () => {
      expect(
        extractUploadedImageUrl({ uploadedImageUrls: ['/uploads/a.png'] }),
      ).toBe('/uploads/a.png');
      expect(extractUploadedImageUrl({})).toBe('');
      expect(extractUploadedImageUrl(null)).toBe('');
    });
  });

  describe('isManualBackedPayment & isXenditBackedPayment', () => {
    it('detects manual vs Xendit backed payments accurately', () => {
      const manualPayment = { id: 'p1', invoice: {} } as unknown as Payment;
      const xenditPayment = {
        id: 'p2',
        invoice: { xendit_invoice_id: 'xi1' },
      } as unknown as Payment;

      expect(isManualBackedPayment(manualPayment)).toBe(true);
      expect(isXenditBackedPayment(manualPayment)).toBe(false);
      expect(isManualBackedPayment(xenditPayment)).toBe(false);
      expect(isXenditBackedPayment(xenditPayment)).toBe(true);
    });
  });

  describe('resolveRegistrationPaymentMethod', () => {
    it('selects Installment only when requested and plan has positive DP', () => {
      const withPlan = {
        installments: [{ downPayment: 500000 }],
      } as unknown as Course;
      const withoutPlan = { installments: [] } as unknown as Course;

      expect(resolveRegistrationPaymentMethod(withPlan, 'installment')).toBe(
        'Installment',
      );
      expect(resolveRegistrationPaymentMethod(withPlan, 'full')).toBe(
        'Full Payment',
      );
      expect(resolveRegistrationPaymentMethod(withoutPlan, 'installment')).toBe(
        'Full Payment',
      );
    });
  });

  describe('buildManualPaymentDto', () => {
    it('rejects invalid Indonesian phone numbers', () => {
      const res = buildManualPaymentDto({
        userId: 'u1',
        courseId: 'c1',
        body: { whatsappNumber: '12345' },
        uploadedFile: '/uploads/proof.png',
        invoicePrefix: 'MANF',
      });
      expect(res.validPhone).toBe(false);
    });

    it('normalizes phone, unknown referral source to Other, and trims promoCode', () => {
      const res = buildManualPaymentDto({
        userId: 'u1',
        courseId: 'c1',
        body: {
          whatsappNumber: '+6281234567890',
          source: 'Unknown Source',
          fullName: 'Indra',
          email: 'indra@example.com',
          promoCode: '  HEMAT50  ',
        },
        uploadedFile: '/uploads/proof.png',
        invoicePrefix: 'MANF',
      });

      expect(res.validPhone).toBe(true);
      if (res.validPhone) {
        expect(res.dto.user_no).toBe('081234567890');
        expect(res.dto.referalSource).toBe('Other');
        expect(res.dto.promoCode).toBe('HEMAT50');
        expect(res.dto.no).toMatch(/^MANF-/);
      }
    });
  });

  describe('extractManualInstallmentApplicant & normalizeApiCheckoutFormData', () => {
    it('maps unknown source to null on API checkout form data', () => {
      const res = normalizeApiCheckoutFormData({
        fullName: 'Indra',
        whatsappNumber: '6281234567890',
        source: 'Social Media',
      });
      expect(res).toEqual({
        validPhone: true,
        formatted: {
          user_fullname: 'Indra',
          user_email: undefined,
          user_no: '081234567890',
          referal_source: null,
          current_status: undefined,
        },
      });
    });

    it('extracts applicant fields for manual monthly installment', () => {
      const applicant = extractManualInstallmentApplicant({
        source: 'Instagram',
        fullName: '  Indra  ',
        whatsappNumber: '+6281234567890',
      });
      expect(applicant).toEqual({
        referalSource: 'Instagram',
        current_status: undefined,
        user_fullname: 'Indra',
        user_email: undefined,
        user_no: '081234567890',
      });
    });
  });

  describe('resolveAdminPaymentReturnUrl', () => {
    it('preserves same-origin pathname + query and blocks cross-origin referer', () => {
      expect(
        resolveAdminPaymentReturnUrl(
          'http://localhost:3000/payment?page=2',
          'localhost:3000',
          'c1',
        ),
      ).toBe('/payment?page=2');

      expect(
        resolveAdminPaymentReturnUrl(
          'https://attacker.com/payment',
          'localhost:3000',
          'c1',
        ),
      ).toBe('/program/detail/program/admin/c1');

      expect(resolveAdminPaymentReturnUrl(undefined, 'localhost:3000')).toBe(
        '/program',
      );
    });
  });
});
