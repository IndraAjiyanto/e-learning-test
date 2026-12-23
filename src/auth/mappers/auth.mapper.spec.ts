import { User } from 'src/entities/user.entity';
import {
  ADMIN_SESSION_MAX_AGE_MS,
  buildBaseUsername,
  buildRegistrationRedirectUrl,
  extractAuthErrorMessage,
  GOOGLE_STUDENT_ONLY_MESSAGE,
  isGoogleLoginConfigured,
  MUST_CHANGE_PASSWORD_TOKEN,
  parseLoginCredentials,
  resolveAuthenticatedRedirect,
  resolveGoogleCallbackOutcome,
  resolvePingResponse,
  resolvePostLoginOutcome,
  resolveRoleRedirectUrl,
  resolveSessionMaxAgeMs,
  USER_SESSION_MAX_AGE_MS,
} from './auth.mapper';

describe('auth.mapper', () => {
  describe('isGoogleLoginConfigured', () => {
    it('returns true when both client id and secret are present', () => {
      expect(
        isGoogleLoginConfigured({
          GOOGLE_OAUTH_CLIENT_ID: ' id ',
          GOOGLE_OAUTH_CLIENT_SECRET: ' secret ',
        }),
      ).toBe(true);
    });

    it('returns false when either value is blank or missing', () => {
      expect(
        isGoogleLoginConfigured({
          GOOGLE_OAUTH_CLIENT_ID: '   ',
          GOOGLE_OAUTH_CLIENT_SECRET: 'secret',
        }),
      ).toBe(false);
      expect(isGoogleLoginConfigured({})).toBe(false);
    });
  });

  describe('resolveRoleRedirectUrl & resolveAuthenticatedRedirect', () => {
    it('maps roles to expected destinations', () => {
      expect(resolveRoleRedirectUrl('user')).toBe('/users/profile');
      expect(resolveRoleRedirectUrl('super_admin')).toBe('/information');
      expect(resolveRoleRedirectUrl('admin')).toBe('/program');
      expect(resolveRoleRedirectUrl('other')).toBe('/dashboard');
      expect(resolveRoleRedirectUrl(undefined)).toBe('/dashboard');
    });

    it('returns null when user is missing or unverified', () => {
      expect(resolveAuthenticatedRedirect(null)).toBeNull();
      expect(
        resolveAuthenticatedRedirect({ role: 'user', isVerified: false }),
      ).toBeNull();
      expect(
        resolveAuthenticatedRedirect({ role: 'admin', isVerified: true }),
      ).toBe('/program');
    });
  });

  describe('resolveSessionMaxAgeMs', () => {
    it('grants longer sessions for admin and super_admin', () => {
      expect(resolveSessionMaxAgeMs('super_admin')).toBe(
        ADMIN_SESSION_MAX_AGE_MS,
      );
      expect(resolveSessionMaxAgeMs('admin')).toBe(ADMIN_SESSION_MAX_AGE_MS);
      expect(resolveSessionMaxAgeMs('user')).toBe(USER_SESSION_MAX_AGE_MS);
    });
  });

  describe('parseLoginCredentials', () => {
    it('extracts string fields and defaults non-strings to empty string', () => {
      expect(
        parseLoginCredentials({ email: 'a@b.com', password: 'secret' }),
      ).toEqual({
        email: 'a@b.com',
        password: 'secret',
      });
      expect(parseLoginCredentials({ email: 123, password: null })).toEqual({
        email: '',
        password: '',
      });
    });
  });

  describe('resolvePostLoginOutcome', () => {
    it('redirects unverified users to send-verify-email', () => {
      const user = { id: 'u1', role: 'user', isVerified: false } as User;
      expect(resolvePostLoginOutcome(user)).toEqual({
        status: 'unverified',
        user,
        redirectUrl: '/users/send-verify-email',
      });
    });

    it('redirects verified student with MUST_CHANGE_PASSWORD to password tab', () => {
      const user = {
        id: 'u1',
        role: 'user',
        isVerified: true,
        resetPasswordToken: MUST_CHANGE_PASSWORD_TOKEN,
      } as User;
      expect(resolvePostLoginOutcome(user)).toEqual({
        status: 'verified',
        user,
        sessionMaxAgeMs: USER_SESSION_MAX_AGE_MS,
        mustChangePassword: true,
        redirectUrl: '/users/profile?tab=password',
      });
    });

    it('keeps admin redirect URL while preserving mustChangePassword flag', () => {
      const user = {
        id: 'a1',
        role: 'super_admin',
        isVerified: true,
        resetPasswordToken: MUST_CHANGE_PASSWORD_TOKEN,
      } as User;
      expect(resolvePostLoginOutcome(user)).toEqual({
        status: 'verified',
        user,
        sessionMaxAgeMs: ADMIN_SESSION_MAX_AGE_MS,
        mustChangePassword: true,
        redirectUrl: '/information',
      });
    });
  });

  describe('resolveGoogleCallbackOutcome', () => {
    it('returns error message from Error or info fallback', () => {
      expect(resolveGoogleCallbackOutcome(new Error('boom'), null)).toEqual({
        status: 'error',
        message: 'boom',
      });
      expect(
        resolveGoogleCallbackOutcome(null, false, { message: 'Cancelled' }),
      ).toEqual({ status: 'error', message: 'Cancelled' });
      expect(resolveGoogleCallbackOutcome(null, null)).toEqual({
        status: 'error',
        message: 'Google login was cancelled or failed.',
      });
    });

    it('rejects non-student roles', () => {
      const admin = { id: 'a1', role: 'admin' } as Express.UserPayload;
      expect(resolveGoogleCallbackOutcome(null, admin)).toEqual({
        status: 'error',
        message: GOOGLE_STUDENT_ONLY_MESSAGE,
      });
    });

    it('accepts student user', () => {
      const student = { id: 'u1', role: 'user' } as Express.UserPayload;
      expect(resolveGoogleCallbackOutcome(null, student)).toEqual({
        status: 'ok',
        user: student,
        sessionMaxAgeMs: USER_SESSION_MAX_AGE_MS,
        redirectUrl: '/users/profile',
      });
    });
  });

  describe('resolvePingResponse', () => {
    it('returns 200 for authenticated user and 401 otherwise', () => {
      expect(resolvePingResponse({ id: 'u1' })).toEqual({
        statusCode: 200,
        body: { status: 'ok', authenticated: true, userId: 'u1' },
      });
      expect(resolvePingResponse(undefined)).toEqual({
        statusCode: 401,
        body: { status: 'unauthenticated', authenticated: false },
      });
    });
  });

  describe('buildRegistrationRedirectUrl', () => {
    it('appends verification token query parameter', () => {
      expect(buildRegistrationRedirectUrl('tok123')).toBe(
        '/users/send-verify-email?token=tok123',
      );
    });
  });

  describe('buildBaseUsername', () => {
    it('prefers display name, then email prefix, then fallback', () => {
      expect(buildBaseUsername('  Alice   Doe  ', 'alice@example.com')).toBe(
        'Alice Doe',
      );
      expect(buildBaseUsername('A', 'budi.santoso@example.com')).toBe(
        'Abudi.santoso',
      );
      expect(buildBaseUsername('', '')).toBe('user123');
    });
  });

  describe('extractAuthErrorMessage', () => {
    it('returns Error message or fallback', () => {
      expect(extractAuthErrorMessage(new Error('Invalid'), 'Fallback')).toBe(
        'Invalid',
      );
      expect(extractAuthErrorMessage(new Error(''), 'Fallback')).toBe(
        'Fallback',
      );
      expect(extractAuthErrorMessage('non-error', 'Fallback')).toBe('Fallback');
    });
  });
});
