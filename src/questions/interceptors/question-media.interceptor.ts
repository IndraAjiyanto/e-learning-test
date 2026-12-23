import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import * as fs from 'fs/promises';
import * as path from 'path';

const IMAGE_TYPES: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/jpg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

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

const ANSWER_IMAGE_FIELDS = [
  'answerImageA',
  'answerImageB',
  'answerImageC',
  'answerImageD',
] as const;

const ANSWER_AUDIO_FIELDS = [
  'answerAudioA',
  'answerAudioB',
  'answerAudioC',
  'answerAudioD',
] as const;

export const QUESTION_MEDIA_FIELDS = [
  { name: 'image', maxCount: 1 },
  { name: 'audio', maxCount: 1 },
  { name: 'answerImageA', maxCount: 1 },
  { name: 'answerImageB', maxCount: 1 },
  { name: 'answerImageC', maxCount: 1 },
  { name: 'answerImageD', maxCount: 1 },
  { name: 'answerAudioA', maxCount: 1 },
  { name: 'answerAudioB', maxCount: 1 },
  { name: 'answerAudioC', maxCount: 1 },
  { name: 'answerAudioD', maxCount: 1 },
];

type QuestionUploadRequest = {
  files?: Record<string, Express.Multer.File[]>;
  body: {
    uploadedImageUrls?: string[];
    uploadedAudioUrls?: string[];
    uploadedAnswerImageUrls?: Array<string | null>;
    uploadedAnswerAudioUrls?: Array<string | null>;
  };
};

@Injectable()
export class QuestionMediaInterceptor implements NestInterceptor {
  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<QuestionUploadRequest>();
    const image = request.files?.image?.[0];
    const audio = request.files?.audio?.[0];
    const answerImages = ANSWER_IMAGE_FIELDS.map(
      (field) => request.files?.[field]?.[0],
    );
    const answerAudios = ANSWER_AUDIO_FIELDS.map(
      (field) => request.files?.[field]?.[0],
    );

    if (image) {
      this.validateFile(image, IMAGE_TYPES, 5 * 1024 * 1024, 'image');
    }
    if (audio) {
      this.validateFile(audio, AUDIO_TYPES, 20 * 1024 * 1024, 'audio');
    }
    answerImages.forEach((file) => {
      if (file) {
        this.validateFile(file, IMAGE_TYPES, 5 * 1024 * 1024, 'answer image');
      }
    });
    answerAudios.forEach((file) => {
      if (file) {
        this.validateFile(
          file,
          AUDIO_TYPES,
          20 * 1024 * 1024,
          'answer voice note',
        );
      }
    });

    const savedFiles: string[] = [];
    try {
      if (image) {
        request.body.uploadedImageUrls = [
          await this.saveFile(image, 'quiz_question'),
        ];
        savedFiles.push(request.body.uploadedImageUrls[0]);
      }
      if (audio) {
        request.body.uploadedAudioUrls = [
          await this.saveFile(audio, 'quiz_question/audio'),
        ];
        savedFiles.push(request.body.uploadedAudioUrls[0]);
      }
      request.body.uploadedAnswerImageUrls = [];
      for (const file of answerImages) {
        if (!file) {
          request.body.uploadedAnswerImageUrls.push(null);
          continue;
        }
        const fileUrl = await this.saveFile(file, 'quiz_answer');
        request.body.uploadedAnswerImageUrls.push(fileUrl);
        savedFiles.push(fileUrl);
      }
      request.body.uploadedAnswerAudioUrls = [];
      for (const file of answerAudios) {
        if (!file) {
          request.body.uploadedAnswerAudioUrls.push(null);
          continue;
        }
        const fileUrl = await this.saveFile(file, 'quiz_answer/audio');
        request.body.uploadedAnswerAudioUrls.push(fileUrl);
        savedFiles.push(fileUrl);
      }
    } catch (error) {
      await Promise.all(savedFiles.map((fileUrl) => this.removeFile(fileUrl)));
      throw error;
    }

    return next.handle();
  }

  private validateFile(
    file: Express.Multer.File,
    allowedTypes: Record<string, string[]>,
    maxSize: number,
    label: string,
  ): void {
    const mimeType = file.mimetype.split(';', 1)[0].trim().toLowerCase();
    const allowedExtensions = allowedTypes[mimeType];
    const extension = path.extname(file.originalname).toLowerCase();

    if (!allowedExtensions || !allowedExtensions.includes(extension)) {
      throw new BadRequestException(
        `Invalid ${label} format. Please upload a supported ${label} file.`,
      );
    }
    if (file.size > maxSize) {
      throw new BadRequestException(
        `${label} file is too large. Maximum size is ${maxSize / 1024 / 1024} MB.`,
      );
    }
  }

  private async saveFile(
    file: Express.Multer.File,
    folder: string,
  ): Promise<string> {
    const extension = path.extname(file.originalname).toLowerCase();
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 15)}${extension}`;
    const uploadDir = path.join(process.cwd(), 'public', 'asset', folder);

    await fs.mkdir(uploadDir, { recursive: true });
    await fs.writeFile(path.join(uploadDir, filename), file.buffer);
    return `/asset/${folder}/${filename}`;
  }

  private async removeFile(fileUrl: string): Promise<void> {
    const filePath = path.resolve(
      process.cwd(),
      'public',
      fileUrl.replace(/^[/\\]+/, ''),
    );
    try {
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
}
