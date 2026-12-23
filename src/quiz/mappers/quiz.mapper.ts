import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Score } from 'src/entities/score.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { UserAnswer } from 'src/entities/user_answer.entity';
import {
  QuestionTypeFlags,
  QuizAttemptsSummary,
  QuizLockedRedirect,
  SafeQuizQuestion,
  SavedQuizAnswersState,
  SavedVoiceAnswerView,
} from '../quiz.types';

export const ALLOWED_QUESTION_MEDIA_PREFIXES = [
  '/asset/quiz_question/',
  '/asset/quiz_answer/',
  '/asset/user_quiz_voice/',
] as const;

export const MAX_VOICE_NOTE_ATTEMPTS = 3;

export function extractQuizErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function buildQuizWeekRedirect(weeksId: string): string {
  return `/week/${weeksId}`;
}

export function buildQuizFormRedirect(quizId: string): string {
  return `/quiz/form/${quizId}`;
}

export function buildSyllabusQuizDetailRedirect(quizId: string): string {
  return `/syllabus/quiz/detail/${quizId}`;
}

export function buildQuizDetailRedirect(
  quiz: Pick<Quiz, 'syllabus'> | null | undefined,
  quizId: string,
): string {
  if (quiz?.syllabus) {
    return buildSyllabusQuizDetailRedirect(quizId);
  }
  return `/quiz/${quizId}`;
}

export function buildQuizLockedRedirect(
  quiz: Quiz,
  userId: string,
): QuizLockedRedirect {
  const courseId = quiz.weeks?.course?.id || quiz.syllabus?.course?.id;
  return {
    message: quiz.syllabus
      ? 'Selesaikan kuis pada silabus sebelumnya terlebih dahulu.'
      : 'Complete the previous session before taking this quiz.',
    redirectUrl: courseId
      ? `/program/myProgram/${userId}?courseId=${courseId}`
      : '/learning',
  };
}

export function isAllowedQuestionMediaUrl(url: string): boolean {
  return ALLOWED_QUESTION_MEDIA_PREFIXES.some((prefix) =>
    url.startsWith(prefix),
  );
}

export function getQuestionTypeFlags(questions: Question[]): QuestionTypeFlags {
  return {
    hasVoiceNote: questions.some((q) => q.questionType === 'voice_note'),
    hasMultipleChoice: questions.some((q) => q.questionType !== 'voice_note'),
  };
}

/**
 * Riwayat nilai diurutkan dari yang terlama untuk penomoran percobaan (1..N),
 * lalu dibalik supaya percobaan terbaru tampil paling atas.
 */
export function buildQuizAttemptsSummary(
  quiz: Pick<Quiz, 'minScore'> | null | undefined,
  scores: Score[],
): QuizAttemptsSummary {
  const minScore = quiz?.minScore ?? 0;
  const byTime = [...scores].sort(
    (a, b) => +new Date(a.createdAt) - +new Date(b.createdAt),
  );
  const attempts = byTime
    .map((score, index) => ({
      ...score,
      attempt: index + 1,
      passed: score.score >= minScore,
    }))
    .reverse();
  const best = byTime.reduce((max, s) => Math.max(max, s.score), 0);
  const passed = byTime.length > 0 && best >= minScore;

  return { attempts, best, passed };
}

export function buildSavedAnswersState(
  savedUserAnswers: UserAnswer[],
): SavedQuizAnswersState {
  const savedAnswers: Record<string, string> = {};
  const savedVoiceAnswers: Record<string, SavedVoiceAnswerView> = {};

  for (const ua of savedUserAnswers) {
    if (ua.question?.id && ua.answer?.id) {
      savedAnswers[ua.question.id] = ua.answer.id;
    }
    if (ua.question?.id && (ua.voiceAudioUrl || ua.transcriptText)) {
      savedVoiceAnswers[ua.question.id] = {
        voiceAudioUrl: ua.voiceAudioUrl ?? null,
        transcriptText: ua.transcriptText ?? null,
        similarityScore: ua.similarityScore ?? null,
        similarityThreshold: ua.question.similarityThreshold ?? 75,
        isCorrect: ua.isCorrect ?? null,
        attemptCount: ua.voiceAttemptCount ?? 0,
        maxAttempts: MAX_VOICE_NOTE_ATTEMPTS,
      };
    }
  }

  return { savedAnswers, savedVoiceAnswers };
}

/**
 * Jangan kirim expectedAnswerText ke browser selama pengerjaan kuis.
 */
export function sanitizeQuestionsForBrowser(
  questions: Question[],
): SafeQuizQuestion[] {
  return questions.map((q) => ({
    ...q,
    isVoiceNote: q.questionType === 'voice_note',
    expectedAnswerText: undefined,
  }));
}

export function isSyllabusQuizUnlocked(
  syllabuses: Syllabus[],
  userScores: Score[],
  quizId: string,
): boolean {
  let previousPassed = true;
  for (let idx = 0; idx < syllabuses.length; idx++) {
    const s = syllabuses[idx];
    const sQuiz: Quiz | null = s.quiz?.[0] ?? null;
    const isUnlocked: boolean = idx === 0 ? true : previousPassed;

    if (sQuiz?.id === quizId) {
      return isUnlocked;
    }

    const minScore = sQuiz?.minScore ?? 80;
    const matchingScores = sQuiz
      ? userScores.filter((sc) => sc.quiz?.id === sQuiz.id)
      : [];
    const bestScore =
      matchingScores.length > 0
        ? Math.max(...matchingScores.map((sc) => Number(sc.score)))
        : null;
    const isPassed: boolean =
      isUnlocked && sQuiz !== null
        ? bestScore !== null && bestScore >= minScore
        : false;
    previousPassed = isUnlocked && isPassed;
  }

  return false;
}
