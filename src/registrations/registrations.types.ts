import { ProcessStatus } from 'src/entities/types/process-status';

export interface RegistrationSubmitBody {
  uploadedImageUrls?: string[];
  user_fullname?: string;
  user_email?: string;
  user_no?: string;
  current_status?: string;
  referal_source?: string;
  attend_program?: string | boolean;
}

export type SubmitRegistrationResult =
  | {
      status: 'invalid_phone';
      message: string;
    }
  | {
      status: 'already_registered';
      jsonMessage: string;
      flashMessage: string;
      redirectUrl: string;
    }
  | {
      status: 'not_found';
      jsonMessage: string;
      flashMessage: string;
      redirectUrl: string;
    }
  | {
      status: 'ok';
      message: string;
      redirectUrl: string;
    }
  | {
      status: 'error';
      message: string;
      redirectUrl: string;
    };

export type RegistrationTargetProcess = Extract<
  ProcessStatus,
  'approved' | 'rejected'
>;

export type UpdateRegistrationProcessResult =
  | {
      status: 'not_found';
      message: string;
      redirectUrl: string;
    }
  | {
      status: 'quota_full';
      message: string;
      redirectUrl: string;
    }
  | {
      status: 'ok';
      message: string;
      redirectUrl: string;
    }
  | {
      status: 'ignored';
    }
  | {
      status: 'error';
      message: string;
      redirectUrl: string;
    };
