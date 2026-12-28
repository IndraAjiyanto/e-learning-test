import { CreateRegistrationsDto } from '../dto/create-registrations.dto';
import { Registration } from 'src/entities/registration.entity';
import {
  buildAdminProgramDetailUrl,
  buildQuotaFullMessage,
  buildRegistrationCreatePayload,
  buildRegistrationProcessUpdatePayload,
  extractRawRegistrationPhone,
  extractRegistrationErrorMessage,
  extractUploadedRegistrationFile,
  resolveNormalizedStudentPhone,
  resolveStudentDisplayName,
  resolveTargetProcessStatus,
} from './registration.mapper';

describe('registration.mapper', () => {
  describe('extractUploadedRegistrationFile', () => {
    it('returns first uploaded image URL when present', () => {
      expect(
        extractUploadedRegistrationFile({
          uploadedImageUrls: ['/uploads/registration/a.png', '/uploads/b.png'],
        }),
      ).toBe('/uploads/registration/a.png');
    });

    it('returns empty string when missing', () => {
      expect(extractUploadedRegistrationFile(undefined)).toBe('');
      expect(extractUploadedRegistrationFile({ uploadedImageUrls: [] })).toBe(
        '',
      );
    });
  });

  describe('extractRawRegistrationPhone', () => {
    it('prefers body user_no over dto user_no and trims whitespace', () => {
      expect(
        extractRawRegistrationPhone(
          { user_no: '  +628123456789  ' },
          { user_no: '08111111111' },
        ),
      ).toBe('+628123456789');
    });

    it('falls back to dto user_no when body user_no is absent', () => {
      expect(
        extractRawRegistrationPhone({}, { user_no: ' 081234567890 ' }),
      ).toBe('081234567890');
    });
  });

  describe('buildRegistrationCreatePayload', () => {
    it('normalizes fields, phone number, and attend_program boolean', () => {
      const dto = {
        user_no: '08111111111',
      } as CreateRegistrationsDto;

      const payload = buildRegistrationCreatePayload('u-1', 'c-1', dto, {
        uploadedImageUrls: ['/uploads/registration/proof.jpg'],
        user_fullname: 'Budi Santoso',
        user_email: 'budi@example.com',
        user_no: '+6281234567890',
        current_status: 'Employee',
        referal_source: 'Instagram',
        attend_program: 'true',
      });

      expect(payload).toEqual({
        file: '/uploads/registration/proof.jpg',
        courseId: 'c-1',
        userId: 'u-1',
        process: 'approved',
        user_fullname: 'Budi Santoso',
        user_email: 'budi@example.com',
        user_no: '081234567890',
        current_status: 'Employee',
        referal_source: 'Instagram',
        attend_program: true,
      });
    });

    it('defaults missing optional fields and handles non-true attend_program', () => {
      const payload = buildRegistrationCreatePayload(
        'u-1',
        'c-1',
        { user_no: '08123456789' } as CreateRegistrationsDto,
        { attend_program: 'false' },
      );

      expect(payload.file).toBe('');
      expect(payload.user_fullname).toBe('');
      expect(payload.user_email).toBe('');
      expect(payload.user_no).toBe('08123456789');
      expect(payload.current_status).toBe('');
      expect(payload.referal_source).toBe('');
      expect(payload.attend_program).toBe(false);
    });
  });

  describe('resolveTargetProcessStatus', () => {
    it('maps approved and acc to approved, rejected to rejected, others to null', () => {
      expect(resolveTargetProcessStatus('approved')).toBe('approved');
      expect(resolveTargetProcessStatus('acc')).toBe('approved');
      expect(resolveTargetProcessStatus('rejected')).toBe('rejected');
      expect(resolveTargetProcessStatus('pending')).toBeNull();
    });
  });

  describe('buildRegistrationProcessUpdatePayload', () => {
    it('attaches file, process, userId, and courseId when relations exist', () => {
      const registration = {
        file: '/uploads/registration/f.png',
        user: { id: 'user-1' },
        course: { id: 'course-1' },
      } as Registration;

      expect(
        buildRegistrationProcessUpdatePayload(registration, {}, 'approved'),
      ).toEqual({
        file: '/uploads/registration/f.png',
        process: 'approved',
        userId: 'user-1',
        courseId: 'course-1',
      });
    });

    it('omits userId and courseId when relations are absent', () => {
      const registration = {
        file: '/uploads/registration/f.png',
      } as Registration;

      expect(
        buildRegistrationProcessUpdatePayload(registration, {}, 'rejected'),
      ).toEqual({
        file: '/uploads/registration/f.png',
        process: 'rejected',
      });
    });
  });

  describe('URL and message helpers', () => {
    it('builds admin program detail URL', () => {
      expect(buildAdminProgramDetailUrl('c-42')).toBe(
        '/program/detail/program/admin/c-42',
      );
      expect(buildAdminProgramDetailUrl(undefined)).toBe(
        '/program/detail/program/admin/',
      );
    });

    it('builds quota full message', () => {
      expect(buildQuotaFullMessage(25)).toBe(
        'Program sudah mencapai kapasitas maksimal (25 siswa). Pendaftaran tidak dapat disetujui.',
      );
    });
  });

  describe('resolveNormalizedStudentPhone & resolveStudentDisplayName', () => {
    it('resolves phone from dto first, then biodata, normalizing to 08 format', () => {
      expect(
        resolveNormalizedStudentPhone('+628123456789', '08111111111'),
      ).toBe('08123456789');
      expect(resolveNormalizedStudentPhone('', '628123456789')).toBe(
        '08123456789',
      );
      expect(resolveNormalizedStudentPhone('', '')).toBeUndefined();
    });

    it('resolves display name priority dto -> biodata -> username', () => {
      expect(resolveStudentDisplayName('A', 'B', 'C')).toBe('A');
      expect(resolveStudentDisplayName('', 'B', 'C')).toBe('B');
      expect(resolveStudentDisplayName('', '', 'C')).toBe('C');
    });
  });

  describe('extractRegistrationErrorMessage', () => {
    it('extracts Error message, object message, or falls back', () => {
      expect(
        extractRegistrationErrorMessage(new Error('Boom'), 'Fallback'),
      ).toBe('Boom');
      expect(
        extractRegistrationErrorMessage({ message: 'Obj err' }, 'Fallback'),
      ).toBe('Obj err');
      expect(extractRegistrationErrorMessage(null, 'Fallback')).toBe(
        'Fallback',
      );
    });
  });
});
