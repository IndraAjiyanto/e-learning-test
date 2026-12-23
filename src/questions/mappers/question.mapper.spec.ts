import { BadRequestException } from '@nestjs/common';
import {
  assertSingleMedia,
  buildQuizRedirectUrl,
  collectObsoleteUpdateMediaUrls,
  collectQuestionMediaUrls,
  collectUploadedMediaUrls,
  extractQuestionErrorMessage,
  extractQuestionMediaUpdates,
  hasMissingMultipleChoiceAnswers,
  normalizeThreshold,
  normalizeVoiceLanguage,
} from './question.mapper';

describe('question.mapper', () => {
  describe('normalizeThreshold', () => {
    it('defaults to 75 for invalid or non-finite values', () => {
      expect(normalizeThreshold(undefined)).toBe(75);
      expect(normalizeThreshold('abc')).toBe(75);
    });

    it('clamps and rounds numeric values between 1 and 100', () => {
      expect(normalizeThreshold(null)).toBe(1);
      expect(normalizeThreshold(0)).toBe(1);
      expect(normalizeThreshold(-10)).toBe(1);
      expect(normalizeThreshold(150)).toBe(100);
      expect(normalizeThreshold('82.6')).toBe(83);
    });
  });

  describe('normalizeVoiceLanguage', () => {
    it('returns allowed voice languages and defaults to id-ID', () => {
      expect(normalizeVoiceLanguage('id-ID')).toBe('id-ID');
      expect(normalizeVoiceLanguage('en-US')).toBe('en-US');
      expect(normalizeVoiceLanguage('ja-JP')).toBe('ja-JP');
      expect(normalizeVoiceLanguage('fr-FR')).toBe('id-ID');
      expect(normalizeVoiceLanguage(undefined)).toBe('id-ID');
    });
  });

  describe('hasMissingMultipleChoiceAnswers', () => {
    it('returns true only for non-voice_note questions with no answers', () => {
      expect(
        hasMissingMultipleChoiceAnswers({
          questionType: 'multiple_choice',
          answers: [],
        }),
      ).toBe(true);
      expect(
        hasMissingMultipleChoiceAnswers({
          questionType: 'multiple_choice',
          answers: undefined,
        }),
      ).toBe(true);
      expect(
        hasMissingMultipleChoiceAnswers({
          questionType: 'voice_note',
          answers: [],
        }),
      ).toBe(false);
    });
  });

  describe('assertSingleMedia', () => {
    it('throws BadRequestException when both image and audio are present', () => {
      expect(() =>
        assertSingleMedia('/img.png', '/aud.mp3', 'Question'),
      ).toThrow(BadRequestException);
      expect(() =>
        assertSingleMedia('/img.png', null, 'Question'),
      ).not.toThrow();
      expect(() =>
        assertSingleMedia(undefined, '/aud.mp3', 'Answer A'),
      ).not.toThrow();
    });
  });

  describe('collectUploadedMediaUrls', () => {
    it('flattens non-empty uploaded URLs across question and answers', () => {
      expect(
        collectUploadedMediaUrls({
          uploadedImageUrls: ['/q.png'],
          uploadedAudioUrls: ['/q.mp3'],
          uploadedAnswerImageUrls: [null, '/a-b.png', null, null],
          uploadedAnswerAudioUrls: ['/a-a.mp3', null, '/a-c.mp3', null],
        }),
      ).toEqual(['/q.png', '/q.mp3', '/a-b.png', '/a-a.mp3', '/a-c.mp3']);
      expect(collectUploadedMediaUrls(undefined)).toEqual([]);
    });
  });

  describe('extractQuestionMediaUpdates', () => {
    it('maps uploads and remove flags cleanly', () => {
      const updates = extractQuestionMediaUpdates({
        uploadedImageUrls: ['/new-q.png'],
        removeAudio: 'true',
        uploadedAnswerImageUrls: ['/new-a.png', null, null, null],
        removeAnswerImageB: 'true',
        uploadedAnswerAudioUrls: [null, null, '/new-c.mp3', null],
        removeAnswerAudioD: 'true',
      });

      expect(updates).toEqual({
        image: '/new-q.png',
        audio: null,
        answerImages: ['/new-a.png', null, undefined, undefined],
        answerAudios: [undefined, undefined, '/new-c.mp3', null],
      });
    });
  });

  describe('collectObsoleteUpdateMediaUrls', () => {
    it('collects all answer media when switching multiple_choice to voice_note', () => {
      const urls = collectObsoleteUpdateMediaUrls(
        {
          image: '/old-q.png',
          audio: null,
          questionType: 'multiple_choice',
          answers: [
            { image: '/a1.png', audio: null },
            { image: null, audio: '/a2.mp3' },
          ],
        },
        {
          imageUpdated: true,
          audioUpdated: false,
          isVoiceNote: true,
          previousType: 'multiple_choice',
          answerImages: [undefined, undefined, undefined, undefined],
          answerAudios: [undefined, undefined, undefined, undefined],
        },
      );

      expect(urls).toEqual(['/old-q.png', '/a1.png', '/a2.mp3']);
    });

    it('collects only replaced/removed answer media for multiple_choice updates', () => {
      const urls = collectObsoleteUpdateMediaUrls(
        {
          image: null,
          audio: '/old-q.mp3',
          questionType: 'multiple_choice',
          answers: [
            { image: '/a1.png', audio: null },
            { image: '/a2.png', audio: null },
            { image: null, audio: '/a3.mp3' },
          ],
        },
        {
          imageUpdated: false,
          audioUpdated: true,
          isVoiceNote: false,
          previousType: 'multiple_choice',
          answerImages: ['/new-a1.png', undefined, undefined, undefined],
          answerAudios: [undefined, undefined, null, undefined],
        },
      );

      expect(urls).toEqual(['/old-q.mp3', '/a1.png', '/a3.mp3']);
    });
  });

  describe('collectQuestionMediaUrls', () => {
    it('collects question and answer media URLs', () => {
      expect(
        collectQuestionMediaUrls({
          image: '/q.png',
          audio: '/q.mp3',
          answers: [
            { image: '/a1.png', audio: null },
            { image: null, audio: '/a2.mp3' },
          ],
        }),
      ).toEqual(['/q.png', '/q.mp3', '/a1.png', '/a2.mp3']);
    });
  });

  describe('extractQuestionErrorMessage & buildQuizRedirectUrl', () => {
    it('extracts Error message or falls back', () => {
      expect(extractQuestionErrorMessage(new Error('boom'), 'fallback')).toBe(
        'boom',
      );
      expect(extractQuestionErrorMessage('nope', 'fallback')).toBe('fallback');
    });

    it('builds quiz redirect URL', () => {
      expect(buildQuizRedirectUrl('quiz-1')).toBe('/quiz/quiz-1');
    });
  });
});
