import { SetMetadata } from '@nestjs/common';

export const VALIDATE_AUDIO_KEY = 'validateAudioOptions';

export interface ValidateAudioOptions {
  folder: string;
  maxSize?: number;
}

export const ValidateAudio = (options: ValidateAudioOptions) =>
  SetMetadata(VALIDATE_AUDIO_KEY, options);
