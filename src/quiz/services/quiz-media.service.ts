import { Injectable } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';
import { isAllowedQuestionMediaUrl } from '../mappers/quiz.mapper';

@Injectable()
export class QuizMediaService {
  async deleteQuestionMedia(url: string): Promise<void> {
    if (!isAllowedQuestionMediaUrl(url)) {
      return;
    }

    const publicPath = path.resolve(process.cwd(), 'public');
    const filePath = path.resolve(publicPath, url.replace(/^[/\\]+/, ''));
    if (!filePath.startsWith(`${publicPath}${path.sep}`)) {
      throw new Error('Invalid question media path');
    }

    try {
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  async deleteQuestionMediaList(
    urls: Array<string | null | undefined>,
  ): Promise<void> {
    await Promise.all(
      urls
        .filter((url): url is string => Boolean(url))
        .map((url) => this.deleteQuestionMedia(url)),
    );
  }
}
