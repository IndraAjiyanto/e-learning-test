import { Injectable } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';

@Injectable()
export class RegistrationMediaService {
  /**
   * Hapus berkas unggahan registrasi di bawah `public/`. Path di luar `public/`
   * (path traversal) diabaikan, dan berkas yang tidak ditemukan tidak dianggap error.
   */
  async deleteFile(url?: string | null): Promise<void> {
    if (!url) return;

    const publicPath = path.resolve(process.cwd(), 'public');
    const filePath = path.resolve(publicPath, url.replace(/^[/\\]+/, ''));
    if (!filePath.startsWith(`${publicPath}${path.sep}`)) {
      return;
    }

    try {
      await fs.unlink(filePath);
    } catch {
      // ignore missing/unreachable file
    }
  }
}
