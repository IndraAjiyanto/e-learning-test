import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Score } from 'src/entities/score.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { UserAnswer } from 'src/entities/user_answer.entity';
import {
  buildQuizAttemptsSummary,
  buildQuizDetailRedirect,
  buildQuizLockedRedirect,
  buildSavedAnswersState,
  extractQuizErrorMessage,
  getQuestionTypeFlags,
  isAllowedQuestionMediaUrl,
  isSyllabusQuizUnlocked,
  sanitizeQuestionsForBrowser,
} from './quiz.mapper';

describe('quiz.mapper', () => {
  describe('extractQuizErrorMessage', () => {
    it('returns Error message when present', () => {
      expect(extractQuizErrorMessage(new Error('Boom'), 'Fallback')).toBe(
        'Boom',
      );
    });

    it('returns fallback for non-Error or empty message', () => {
      expect(extractQuizErrorMessage('oops', 'Fallback')).toBe('Fallback');
      expect(extractQuizErrorMessage(new Error(''), 'Fallback')).toBe(
        'Fallback',
      );
    });
  });

  describe('buildQuizDetailRedirect', () => {
    it('redirects syllabus quizzes to syllabus detail page', () => {
      expect(
        buildQuizDetailRedirect({ syllabus: { id: 'syl-1' } } as Quiz, 'q-1'),
      ).toBe('/syllabus/quiz/detail/q-1');
    });

    it('redirects week quizzes to quiz detail page', () => {
      expect(
        buildQuizDetailRedirect({ syllabus: null } as unknown as Quiz, 'q-1'),
      ).toBe('/quiz/q-1');
      expect(buildQuizDetailRedirect(null, 'q-1')).toBe('/quiz/q-1');
    });
  });

  describe('buildQuizLockedRedirect', () => {
    it('returns Indonesian message and course redirect for syllabus quiz', () => {
      const quiz = {
        syllabus: { course: { id: 'course-1' } },
      } as Quiz;
      expect(buildQuizLockedRedirect(quiz, 'user-1')).toEqual({
        message: 'Selesaikan kuis pada silabus sebelumnya terlebih dahulu.',
        redirectUrl: '/program/myProgram/user-1?courseId=course-1',
      });
    });

    it('falls back to /learning when courseId is unavailable', () => {
      const quiz = { weeks: {} } as Quiz;
      expect(buildQuizLockedRedirect(quiz, 'user-1')).toEqual({
        message: 'Complete the previous session before taking this quiz.',
        redirectUrl: '/learning',
      });
    });
  });

  describe('isAllowedQuestionMediaUrl', () => {
    it('accepts only allowed question, answer, and voice media prefixes', () => {
      expect(isAllowedQuestionMediaUrl('/asset/quiz_question/a.png')).toBe(
        true,
      );
      expect(isAllowedQuestionMediaUrl('/asset/quiz_answer/b.mp3')).toBe(true);
      expect(isAllowedQuestionMediaUrl('/asset/user_quiz_voice/c.webm')).toBe(
        true,
      );
      expect(isAllowedQuestionMediaUrl('/asset/courses/d.png')).toBe(false);
    });
  });

  describe('buildQuizAttemptsSummary', () => {
    it('numbers attempts chronologically and reverses order for display', () => {
      const scores = [
        { id: 's-2', score: 85, createdAt: new Date('2026-12-02T10:00:00Z') },
        { id: 's-1', score: 50, createdAt: new Date('2026-12-01T10:00:00Z') },
      ] as Score[];

      const summary = buildQuizAttemptsSummary({ minScore: 80 }, scores);

      expect(summary.best).toBe(85);
      expect(summary.passed).toBe(true);
      expect(summary.attempts).toHaveLength(2);
      expect(summary.attempts[0]).toMatchObject({
        id: 's-2',
        attempt: 2,
        passed: true,
      });
      expect(summary.attempts[1]).toMatchObject({
        id: 's-1',
        attempt: 1,
        passed: false,
      });
    });

    it('marks quiz as not passed when there are no attempts', () => {
      const summary = buildQuizAttemptsSummary({ minScore: 0 }, []);
      expect(summary).toEqual({ attempts: [], best: 0, passed: false });
    });
  });

  describe('buildSavedAnswersState', () => {
    it('maps multiple-choice and voice note saved answers', () => {
      const rows = [
        {
          question: { id: 'q-mc' },
          answer: { id: 'a-1' },
        },
        {
          question: { id: 'q-vn', similarityThreshold: 80 },
          voiceAudioUrl: '/asset/user_quiz_voice/1.webm',
          transcriptText: 'konnichiwa',
          similarityScore: 92,
          isCorrect: true,
          voiceAttemptCount: 2,
        },
      ] as unknown as UserAnswer[];

      expect(buildSavedAnswersState(rows)).toEqual({
        savedAnswers: { 'q-mc': 'a-1' },
        savedVoiceAnswers: {
          'q-vn': {
            voiceAudioUrl: '/asset/user_quiz_voice/1.webm',
            transcriptText: 'konnichiwa',
            similarityScore: 92,
            similarityThreshold: 80,
            isCorrect: true,
            attemptCount: 2,
            maxAttempts: 3,
          },
        },
      });
    });
  });

  describe('sanitizeQuestionsForBrowser & getQuestionTypeFlags', () => {
    it('removes expectedAnswerText and computes type flags', () => {
      const questions = [
        {
          id: 'q-1',
          questionType: 'multiple_choice',
          expectedAnswerText: 'secret-1',
        },
        {
          id: 'q-2',
          questionType: 'voice_note',
          expectedAnswerText: 'secret-2',
        },
      ] as Question[];

      expect(getQuestionTypeFlags(questions)).toEqual({
        hasVoiceNote: true,
        hasMultipleChoice: true,
      });

      const safe = sanitizeQuestionsForBrowser(questions);
      expect(safe[0]).toMatchObject({
        id: 'q-1',
        isVoiceNote: false,
        expectedAnswerText: undefined,
      });
      expect(safe[1]).toMatchObject({
        id: 'q-2',
        isVoiceNote: true,
        expectedAnswerText: undefined,
      });
    });
  });

  describe('isSyllabusQuizUnlocked', () => {
    const syllabuses = [
      { id: 'syl-1', quiz: [{ id: 'q-1', minScore: 70 }] },
      { id: 'syl-2', quiz: [{ id: 'q-2', minScore: 80 }] },
    ] as Syllabus[];

    it('unlocks first syllabus quiz and locks second until first is passed', () => {
      expect(isSyllabusQuizUnlocked(syllabuses, [], 'q-1')).toBe(true);
      expect(isSyllabusQuizUnlocked(syllabuses, [], 'q-2')).toBe(false);
    });

    it('unlocks second syllabus quiz when first quiz passes minScore', () => {
      const scores = [{ quiz: { id: 'q-1' }, score: 75 }] as Score[];
      expect(isSyllabusQuizUnlocked(syllabuses, scores, 'q-2')).toBe(true);
    });

    it('keeps second syllabus quiz locked when first quiz score is below minScore', () => {
      const scores = [{ quiz: { id: 'q-1' }, score: 69 }] as Score[];
      expect(isSyllabusQuizUnlocked(syllabuses, scores, 'q-2')).toBe(false);
    });
  });
});
