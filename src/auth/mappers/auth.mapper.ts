import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
} from 'src/common/utils/username.util';
import { User } from 'src/entities/user.entity';
import {
  AuthSessionUser,
  GoogleCallbackInfo,
  GoogleCallbackOutcome,
  LoginCredentials,
  LoginOutcome,
  PingResponse,
} from '../auth.types';

export const USER_SESSION_MAX_AGE_MS = 3_600_000;
export const ADMIN_SESSION_MAX_AGE_MS = 7_200_000;
export const MUST_CHANGE_PASSWORD_TOKEN = 'MUST_CHANGE_PASSWORD';
export const UNVERIFIED_REDIRECT_URL = '/users/send-verify-email';
export const STUDENT_PROFILE_REDIRECT_URL = '/users/profile';
export const STUDENT_PASSWORD_TAB_REDIRECT_URL = '/users/profile?tab=password';
export const SUPER_ADMIN_REDIRECT_URL = '/information';
export const ADMIN_REDIRECT_URL = '/program';
export const DEFAULT_REDIRECT_URL = '/dashboard';
export const GOOGLE_STUDENT_ONLY_MESSAGE =
  'Google login is only available for student accounts. Please sign in with your email and password.';

export function isGoogleLoginConfigured(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return Boolean(
    env.GOOGLE_OAUTH_CLIENT_ID?.trim() &&
    env.GOOGLE_OAUTH_CLIENT_SECRET?.trim(),
  );
}

export function resolveRoleRedirectUrl(role?: string | null): string {
  if (role === 'user') {
    return STUDENT_PROFILE_REDIRECT_URL;
  }
  if (role === 'super_admin') {
    return SUPER_ADMIN_REDIRECT_URL;
  }
  if (role === 'admin') {
    return ADMIN_REDIRECT_URL;
  }
  return DEFAULT_REDIRECT_URL;
}

export function resolveAuthenticatedRedirect(
  user?: AuthSessionUser | null,
): string | null {
  if (!user || !user.isVerified) {
    return null;
  }
  return resolveRoleRedirectUrl(user.role);
}

export function resolveSessionMaxAgeMs(role?: string | null): number {
  const isAdmin = role === 'super_admin' || role === 'admin';
  return isAdmin ? ADMIN_SESSION_MAX_AGE_MS : USER_SESSION_MAX_AGE_MS;
}

export function parseLoginCredentials(
  body?: Record<string, unknown> | null,
): LoginCredentials {
  return {
    email: typeof body?.email === 'string' ? body.email : '',
    password: typeof body?.password === 'string' ? body.password : '',
  };
}

export function resolvePostLoginOutcome(user: User): LoginOutcome {
  if (user.isVerified === false) {
    return {
      status: 'unverified',
      user,
      redirectUrl: UNVERIFIED_REDIRECT_URL,
    };
  }

  const mustChangePassword =
    user.resetPasswordToken === MUST_CHANGE_PASSWORD_TOKEN;
  const redirectUrl =
    mustChangePassword && user.role === 'user'
      ? STUDENT_PASSWORD_TAB_REDIRECT_URL
      : resolveRoleRedirectUrl(user.role);

  return {
    status: 'verified',
    user,
    sessionMaxAgeMs: resolveSessionMaxAgeMs(user.role),
    mustChangePassword,
    redirectUrl,
  };
}

export function resolveGoogleCallbackOutcome(
  err: unknown,
  user: Express.UserPayload | false | null,
  info?: GoogleCallbackInfo,
): GoogleCallbackOutcome {
  if (err || !user) {
    const message =
      err instanceof Error
        ? err.message
        : info?.message || 'Google login was cancelled or failed.';
    return { status: 'error', message };
  }

  if (user.role !== 'user') {
    return {
      status: 'error',
      message: GOOGLE_STUDENT_ONLY_MESSAGE,
    };
  }

  return {
    status: 'ok',
    user,
    sessionMaxAgeMs: USER_SESSION_MAX_AGE_MS,
    redirectUrl: STUDENT_PROFILE_REDIRECT_URL,
  };
}

export function resolvePingResponse(
  user?: { id: string } | null,
): PingResponse {
  if (user) {
    return {
      statusCode: 200,
      body: {
        status: 'ok',
        authenticated: true,
        userId: user.id,
      },
    };
  }

  return {
    statusCode: 401,
    body: {
      status: 'unauthenticated',
      authenticated: false,
    },
  };
}

export function buildRegistrationRedirectUrl(
  verificationToken?: string | null,
): string {
  return `${UNVERIFIED_REDIRECT_URL}?token=${verificationToken}`;
}

export function buildBaseUsername(name?: string, email?: string): string {
  const rawName = (name ?? '').replace(/\s+/g, ' ').trim();
  if (rawName.length >= USERNAME_MIN_LENGTH) {
    return rawName.slice(0, USERNAME_MAX_LENGTH);
  }

  const emailPrefix = (email?.split('@')[0] ?? '').replace(/\s+/g, ' ').trim();
  const candidate = `${rawName}${emailPrefix}`.trim();
  if (candidate.length >= USERNAME_MIN_LENGTH) {
    return candidate.slice(0, USERNAME_MAX_LENGTH);
  }

  return 'user123';
}

export function extractAuthErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
