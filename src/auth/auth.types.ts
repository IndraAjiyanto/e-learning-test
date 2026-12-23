import { User } from 'src/entities/user.entity';

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthSessionUser {
  id?: string;
  role?: string;
  isVerified?: boolean;
}

export type LoginOutcome =
  | {
      status: 'unverified';
      user: User;
      redirectUrl: string;
    }
  | {
      status: 'verified';
      user: User;
      sessionMaxAgeMs: number;
      mustChangePassword: boolean;
      redirectUrl: string;
    };

export interface RegisterAccountResult {
  user: User;
  redirectUrl: string;
}

export interface GoogleCallbackInfo {
  message?: string;
}

export type GoogleCallbackOutcome =
  | {
      status: 'error';
      message: string;
    }
  | {
      status: 'ok';
      user: Express.UserPayload;
      sessionMaxAgeMs: number;
      redirectUrl: string;
    };

export type CourseRegistrationViewResult =
  | { view: 'login' }
  | {
      view: 'user/mycourse';
      data: {
        user: Express.UserPayload;
        course: unknown;
      };
    };

export type PingResponse =
  | {
      statusCode: 200;
      body: {
        status: 'ok';
        authenticated: true;
        userId: string;
      };
    }
  | {
      statusCode: 401;
      body: {
        status: 'unauthenticated';
        authenticated: false;
      };
    };
