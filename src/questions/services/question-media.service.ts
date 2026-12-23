import { BadRequestException, Injectable } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';

@Injectable()
export class QuestionMediaService {
  async deleteFile(url: string): Promise<void> {
    if (!url) return;

    const publicPath = path.resolve(process.cwd(), 'public');
    const filePath = path.resolve(publicPath, url.replace(/^[/\\]+/, ''));
    if (!filePath.startsWith(`${publicPath}${path.sep}`)) {
      throw new BadRequestException('Invalid question media path');
    }

    try {
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  async deleteFiles(urls: Array<string | null | undefined>): Promise<void> {
    const validUrls = urls.filter((url): url is string => Boolean(url));
    if (validUrls.length === 0) return;
    await Promise.all(validUrls.map((url) => this.deleteFile(url)));
  }
}
