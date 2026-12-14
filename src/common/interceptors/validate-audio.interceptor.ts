import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Observable } from 'rxjs';
import {
  VALIDATE_AUDIO_KEY,
  ValidateAudioOptions,
} from '../decorators/validate-audio.decorator';

const AUDIO_TYPES: Record<string, string[]> = {
  'audio/aac': ['.aac'],
  'audio/mp4': ['.m4a', '.mp4'],
  'audio/mpeg': ['.mp3'],
  'audio/mp3': ['.mp3'],
  'audio/ogg': ['.oga', '.ogg'],
  'audio/wav': ['.wav'],
  'audio/wave': ['.wav'],
  'audio/webm': ['.webm'],
  'audio/x-m4a': ['.m4a'],
  'audio/x-wav': ['.wav'],
};

type AudioUploadRequest = {
  file?: Express.Multer.File;
  body: { uploadedAudioUrls?: string[] };
};

@Injectable()
export class ValidateAudioInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<AudioUploadRequest>();
    const options = this.reflector.get<ValidateAudioOptions>(
      VALIDATE_AUDIO_KEY,
      context.getHandler(),
    );

    if (!options) return next.handle();
    if (!request.file) return next.handle();

    const mimeType = request.file.mimetype
      .split(';', 1)[0]
      .trim()
      .toLowerCase();
    const extension = path.extname(request.file.originalname).toLowerCase();
    const allowedExtensions = AUDIO_TYPES[mimeType];
    const maxSize = options.maxSize ?? 20 * 1024 * 1024;

    if (!allowedExtensions?.includes(extension)) {
      throw new BadRequestException(
        'Invalid audio format. Upload MP3, WAV, OGG, M4A, AAC, or WEBM audio.',
      );
    }
    if (request.file.size <= 0) {
      throw new BadRequestException('The audio file is empty.');
    }
    if (request.file.size > maxSize) {
      throw new BadRequestException(
        `Audio file is too large. Maximum size is ${maxSize / 1024 / 1024} MB.`,
      );
    }
    if (!request.file.buffer) {
      throw new BadRequestException('The audio file could not be read.');
    }

    const uploadDir = path.join(
      process.cwd(),
      'public',
      'asset',
      options.folder,
    );
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 15)}${extension}`;
    await fs.mkdir(uploadDir, { recursive: true });
    await fs.writeFile(path.join(uploadDir, filename), request.file.buffer);

    request.body.uploadedAudioUrls = [`/asset/${options.folder}/${filename}`];
    return next.handle();
  }
}
