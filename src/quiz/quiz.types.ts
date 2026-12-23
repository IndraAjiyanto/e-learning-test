import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Score } from 'src/entities/score.entity';

export interface QuizAttemptView extends Score {
  attempt: number;
  passed: boolean;
}

export interface QuizAttemptsSummary {
  attempts: QuizAttemptView[];
  best: number;
  passed: boolean;
}

export interface QuestionTypeFlags {
  hasVoiceNote: boolean;
  hasMultipleChoice: boolean;
}

export interface SavedVoiceAnswerView {
  voiceAudioUrl: string | null;
  transcriptText: string | null;
  similarityScore: number | null;
  similarityThreshold: number;
  isCorrect: boolean | null;
  attemptCount: number;
  maxAttempts: number;
}

export interface SavedQuizAnswersState {
  savedAnswers: Record<string, string>;
  savedVoiceAnswers: Record<string, SavedVoiceAnswerView>;
}

export interface SafeQuizQuestion extends Omit<Question, 'expectedAnswerText'> {
  isVoiceNote: boolean;
  expectedAnswerText: undefined;
}

export interface QuizLockedRedirect {
  message: string;
  redirectUrl: string;
}

export type QuizAdminDetailResult =
  | {
      status: 'redirect_syllabus';
      redirectUrl: string;
    }
  | {
      status: 'render';
      quiz: Quiz | null;
      questions: Question[];
      isAttempted: boolean;
    };

export type QuizOverviewResult =
  | {
      status: 'locked';
      message: string;
      redirectUrl: string;
    }
  | {
      status: 'render';
      quiz: Quiz;
      scores: Score[];
      questions: Question[];
      attempts: QuizAttemptView[];
      best: number;
      isOngoing: boolean;
      passed: boolean;
      hasVoiceNote: boolean;
      hasMultipleChoice: boolean;
      questionCount: number;
    };

export type QuizStartResult =
  | {
      status: 'locked';
      message: string;
      redirectUrl: string;
    }
  | {
      status: 'already_passed';
      redirectUrl: string;
    }
  | {
      status: 'unavailable';
      redirectUrl: string;
    }
  | {
      status: 'render';
      quizId: string;
      quiz: Quiz;
      pertanyaan: SafeQuizQuestion[];
      savedAnswers: Record<string, string>;
      savedVoiceAnswers: Record<string, SavedVoiceAnswerView>;
      hasVoiceNote: boolean;
      hasMultipleChoice: boolean;
      isOngoing: boolean;
      remainingTime?: number;
      check: boolean;
    };

export type QuizMutationResult =
  | {
      status: 'ok';
      redirectUrl: string;
    }
  | {
      status: 'error';
      message: string;
      redirectUrl: string;
    };
