import {
  LOGBOOK_DISABLED_REDIRECT_URL,
  buildCreateLogbookPayload,
  buildLogbookMyProgramUrl,
  buildLogbookSessionUrl,
  extractLogbookErrorMessage,
  extractUploadedDocumentationUrl,
  formatLogbookErrorForLog,
  isLogbookAdminRole,
  isLogbookEnabledForSession,
  isLogbookStatusLocked,
  resolveLogbookAudience,
  resolveLogbookRedirectUrl,
} from './logbook.mapper';
import { CreateLogbookDto } from '../dto/create-logbook.dto';
import { Course } from 'src/entities/course.entity';

describe('logbook.mapper', () => {
  const session = { id: 'session-1', weeks: { course: { id: 'course-1' } } };

  it('exposes the disabled redirect URL', () => {
    expect(LOGBOOK_DISABLED_REDIRECT_URL).toBe('/users/profile');
  });

  describe('roles & audience', () => {
    it('detects admin roles', () => {
      expect(isLogbookAdminRole('admin')).toBe(true);
      expect(isLogbookAdminRole('super_admin')).toBe(true);
      expect(isLogbookAdminRole('user')).toBe(false);
      expect(isLogbookAdminRole(undefined)).toBe(false);
    });

    it('resolves audience', () => {
      expect(resolveLogbookAudience('super_admin')).toBe('admin');
      expect(resolveLogbookAudience('user')).toBe('user');
      expect(resolveLogbookAudience('mentor')).toBeNull();
      expect(resolveLogbookAudience(null)).toBeNull();
    });
  });

  describe('redirect URLs', () => {
    it('builds session & myProgram URLs', () => {
      expect(buildLogbookSessionUrl('s-1')).toBe('/session/s-1');
      expect(buildLogbookMyProgramUrl('u-1', 'c-1')).toBe(
        '/program/myProgram/u-1?courseId=c-1',
      );
    });

    it('redirects admins to the session page', () => {
      expect(
        resolveLogbookRedirectUrl({ id: 'a-1', role: 'admin' }, session),
      ).toBe('/session/session-1');
    });

    it('redirects participants to myProgram of the session course', () => {
      expect(
        resolveLogbookRedirectUrl({ id: 'u-1', role: 'user' }, session),
      ).toBe('/program/myProgram/u-1?courseId=course-1');
    });

    it('returns null for unknown roles or missing actor', () => {
      expect(
        resolveLogbookRedirectUrl({ id: 'x', role: 'mentor' }, session),
      ).toBeNull();
      expect(resolveLogbookRedirectUrl(undefined, session)).toBeNull();
    });
  });

  describe('extractUploadedDocumentationUrl', () => {
    it('returns the first uploaded URL or null', () => {
      expect(
        extractUploadedDocumentationUrl({ uploadedImageUrls: ['/a.png'] }),
      ).toBe('/a.png');
      expect(extractUploadedDocumentationUrl({ uploadedImageUrls: [] })).toBe(
        null,
      );
      expect(extractUploadedDocumentationUrl(undefined)).toBeNull();
    });
  });

  describe('buildCreateLogbookPayload', () => {
    const dto = {
      activity: 'Belajar',
      userId: 'other-user',
      process: 'approved',
    } as CreateLogbookDto;

    it('forces own userId and process status for participants', () => {
      const payload = buildCreateLogbookPayload(
        dto,
        'session-1',
        { id: 'u-1', role: 'user' },
        '/doc.png',
      );
      expect(payload).toMatchObject({
        activity: 'Belajar',
        userId: 'u-1',
        process: 'process',
        sessionId: 'session-1',
        documentation: '/doc.png',
      });
      expect(dto.userId).toBe('other-user');
    });

    it('keeps selected userId and approves for admins', () => {
      const payload = buildCreateLogbookPayload(
        { ...dto, process: 'process' },
        'session-1',
        { id: 'a-1', role: 'super_admin' },
        null,
      );
      expect(payload).toMatchObject({
        userId: 'other-user',
        process: 'approved',
        sessionId: 'session-1',
        documentation: null,
      });
    });
  });

  describe('isLogbookEnabledForSession', () => {
    it('is enabled for bootcamp even when the column is false', () => {
      expect(
        isLogbookEnabledForSession({
          weeks: {
            course: {
              programType: 'bootcamp',
              logbookEnabled: false,
            } as Course,
          },
        }),
      ).toBe(true);
    });

    it('respects the switch for non-bootcamp programs', () => {
      expect(
        isLogbookEnabledForSession({
          weeks: {
            course: {
              programType: 'non_bootcamp',
              logbookEnabled: false,
            } as Course,
          },
        }),
      ).toBe(false);
    });
  });

  it('detects locked statuses', () => {
    expect(isLogbookStatusLocked('approved')).toBe(true);
    expect(isLogbookStatusLocked('rejected')).toBe(true);
    expect(isLogbookStatusLocked('process')).toBe(false);
    expect(isLogbookStatusLocked(undefined)).toBe(false);
  });

  describe('error helpers', () => {
    it('extracts messages with fallback', () => {
      expect(extractLogbookErrorMessage(new Error('boom'), 'fb')).toBe('boom');
      expect(extractLogbookErrorMessage(new Error(''), 'fb')).toBe('fb');
      expect(extractLogbookErrorMessage('x', 'fb')).toBe('fb');
    });

    it('formats errors for logs preferring HttpException response', () => {
      expect(formatLogbookErrorForLog({ response: { message: 'bad' } })).toBe(
        '{"message":"bad"}',
      );
      expect(formatLogbookErrorForLog({ response: 'raw' })).toBe('raw');
      expect(formatLogbookErrorForLog(new Error('oops'))).toBe('oops');
      expect(formatLogbookErrorForLog(42)).toBe('42');
    });
  });
});
