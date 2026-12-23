import { BadRequestException } from '@nestjs/common';
import { Answer } from 'src/entities/answer.entity';
import { Question, VoiceLanguage } from 'src/entities/question.entity';
import {
  QuestionMediaUpdates,
  QuestionUpdateBody,
  QuestionUploadBody,
} from '../questions.types';

export const ANSWER_LETTERS = ['A', 'B', 'C', 'D'] as const;

export const ALLOWED_VOICE_LANGUAGES: readonly VoiceLanguage[] = [
  'id-ID',
  'en-US',
  'ja-JP',
];

export function normalizeThreshold(raw?: number | string | null): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 75;
  return Math.min(100, Math.max(1, Math.round(parsed)));
}

export function normalizeVoiceLanguage(raw?: string | null): VoiceLanguage {
  if (raw && (ALLOWED_VOICE_LANGUAGES as readonly string[]).includes(raw)) {
    return raw as VoiceLanguage;
  }
  return 'id-ID';
}

export function hasMissingMultipleChoiceAnswers(
  question: Pick<Question, 'questionType'> & { answers?: Answer[] | null },
): boolean {
  return (
    question.questionType !== 'voice_note' &&
    (!question.answers || question.answers.length === 0)
  );
}

export function assertSingleMedia(
  image: string | null | undefined,
  audio: string | null | undefined,
  targetLabel: string,
): void {
  if (image && audio) {
    throw new BadRequestException(
      `${targetLabel} can only have one type of media: an image or a voice note.`,
    );
  }
}

export function collectUploadedMediaUrls(
  uploaded?: QuestionUploadBody | null,
): string[] {
  if (!uploaded) return [];
  return [
    ...(uploaded.uploadedImageUrls || []),
    ...(uploaded.uploadedAudioUrls || []),
    ...(uploaded.uploadedAnswerImageUrls || []).filter((url): url is string =>
      Boolean(url),
    ),
    ...(uploaded.uploadedAnswerAudioUrls || []).filter((url): url is string =>
      Boolean(url),
    ),
  ];
}

export function extractQuestionMediaUpdates(
  body?: QuestionUpdateBody | null,
): QuestionMediaUpdates {
  const uploadedImage = body?.uploadedImageUrls?.[0];
  const uploadedAudio = body?.uploadedAudioUrls?.[0];

  const image = uploadedImage
    ? uploadedImage
    : body?.removeImage === 'true'
      ? null
      : undefined;
  const audio = uploadedAudio
    ? uploadedAudio
    : body?.removeAudio === 'true'
      ? null
      : undefined;

  const removeAnswerImages: Record<string, string | undefined> = {
    A: body?.removeAnswerImageA,
    B: body?.removeAnswerImageB,
    C: body?.removeAnswerImageC,
    D: body?.removeAnswerImageD,
  };
  const answerImages = ANSWER_LETTERS.map((letter, index) => {
    const uploadedUrl = body?.uploadedAnswerImageUrls?.[index];
    const removeImage = removeAnswerImages[letter] === 'true';
    return uploadedUrl || removeImage ? (uploadedUrl ?? null) : undefined;
  });

  const removeAnswerAudios: Record<string, string | undefined> = {
    A: body?.removeAnswerAudioA,
    B: body?.removeAnswerAudioB,
    C: body?.removeAnswerAudioC,
    D: body?.removeAnswerAudioD,
  };
  const answerAudios = ANSWER_LETTERS.map((letter, index) => {
    const uploadedUrl = body?.uploadedAnswerAudioUrls?.[index];
    const removeAudio = removeAnswerAudios[letter] === 'true';
    return uploadedUrl || removeAudio ? (uploadedUrl ?? null) : undefined;
  });

  return { image, audio, answerImages, answerAudios };
}

export function collectObsoleteUpdateMediaUrls(
  question: Pick<Question, 'image' | 'audio' | 'questionType'> & {
    answers?: Array<Pick<Answer, 'image' | 'audio'>> | null;
  },
  params: {
    imageUpdated: boolean;
    audioUpdated: boolean;
    isVoiceNote: boolean;
    previousType: Question['questionType'];
    answerImages: Array<string | null | undefined>;
    answerAudios: Array<string | null | undefined>;
  },
): string[] {
  const urls: string[] = [];
  if (question.image && params.imageUpdated) {
    urls.push(question.image);
  }
  if (question.audio && params.audioUpdated) {
    urls.push(question.audio);
  }

  const answers = question.answers ?? [];
  if (params.isVoiceNote && params.previousType !== 'voice_note') {
    for (const answer of answers) {
      if (answer.image) urls.push(answer.image);
      if (answer.audio) urls.push(answer.audio);
    }
  } else if (!params.isVoiceNote) {
    answers.forEach((answer, index) => {
      if (answer.image && params.answerImages[index] !== undefined) {
        urls.push(answer.image);
      }
      if (answer.audio && params.answerAudios[index] !== undefined) {
        urls.push(answer.audio);
      }
    });
  }

  return urls;
}

export function collectQuestionMediaUrls(
  question: Pick<Question, 'image' | 'audio'> & {
    answers?: Array<Pick<Answer, 'image' | 'audio'>> | null;
  },
): string[] {
  const urls: string[] = [];
  if (question.image) urls.push(question.image);
  if (question.audio) urls.push(question.audio);
  for (const answer of question.answers ?? []) {
    if (answer.image) urls.push(answer.image);
    if (answer.audio) urls.push(answer.audio);
  }
  return urls;
}

export function extractQuestionErrorMessage(
  error: unknown,
  fallback: string,
): string {
  return (error instanceof Error ? error.message : null) || fallback;
}

export function buildQuizRedirectUrl(quizId: string): string {
  return `/quiz/${quizId}`;
}
