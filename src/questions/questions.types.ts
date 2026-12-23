import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Session } from 'src/entities/session.entity';

export interface QuestionUploadBody {
  uploadedImageUrls?: string[];
  uploadedAudioUrls?: string[];
  uploadedAnswerImageUrls?: Array<string | null>;
  uploadedAnswerAudioUrls?: Array<string | null>;
}

export interface QuestionUpdateBody extends QuestionUploadBody {
  removeImage?: string;
  removeAudio?: string;
  removeAnswerImageA?: string;
  removeAnswerImageB?: string;
  removeAnswerImageC?: string;
  removeAnswerImageD?: string;
  removeAnswerAudioA?: string;
  removeAnswerAudioB?: string;
  removeAnswerAudioC?: string;
  removeAnswerAudioD?: string;
}

export interface QuestionCreateFormViewData {
  quiz: Quiz | null;
}

export interface QuestionEditFormViewData {
  question: Question;
  isAttempted: boolean;
}

export interface QuestionSessionQuizViewData {
  questions: Question[];
  session: Session;
  courseId: string;
}

export interface QuestionMediaUpdates {
  image?: string | null;
  audio?: string | null;
  answerImages: Array<string | null | undefined>;
  answerAudios: Array<string | null | undefined>;
}

export type CreateQuestionWorkflowResult =
  | {
      status: 'ok';
      redirectUrl: string;
    }
  | {
      status: 'locked';
      redirectUrl: string;
    }
  | {
      status: 'error';
      message: string;
      redirectUrl: string;
    };

export type UpdateQuestionWorkflowResult =
  | {
      status: 'ok';
      redirectUrl: string;
    }
  | {
      status: 'error';
      message: string;
      redirectUrl: string;
    };

export type RemoveQuestionWorkflowResult =
  | {
      status: 'ok';
      redirectUrl: string;
    }
  | {
      status: 'locked';
      redirectUrl: string;
    }
  | {
      status: 'error';
      message: string;
      redirectUrl: string;
    };
