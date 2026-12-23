import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as ps from 'fs/promises';
import * as path from 'path';
import {
  extractContentImageUrls,
  parseEditorJsContent,
} from '../mappers/portfolio.mapper';

interface EditorJsImageBlock {
  type: string;
  data?: {
    file?: {
      url?: string;
    };
  };
}

@Injectable()
export class PortfolioMediaService {
  async deleteFile(url: string): Promise<void> {
    if (!url) return;

    try {
      const filePath = path.join(process.cwd(), 'public', url);
      await ps.unlink(filePath);
    } catch {
      // ignore
    }
  }

  async deleteFiles(urls: string[]): Promise<void> {
    const unique = [...new Set(urls.filter(Boolean))];
    await Promise.all(unique.map((url) => this.deleteFile(url)));
  }

  /**
   * Memindahkan file gambar di dalam konten (baik HTML Quill maupun EditorJS
   * JSON legacy) dari folder temp ke folder tujuan permanen.
   */
  moveContentImages(
    isi: string,
    oldFolder: string,
    newFolder: string,
    deleteFileInFolder?: string,
  ): string {
    if (!isi) return isi;
    const contentStr = String(isi).trim();
    const tempDir = path.join(process.cwd(), 'public' + oldFolder);
    const finalDir = path.join(process.cwd(), 'public' + newFolder);
    fs.mkdirSync(finalDir, { recursive: true });

    const moveImageFile = (oldUrl: string): string => {
      const fileName = oldUrl.split('/').pop() || '';
      const oldPath = path.join(tempDir, fileName);
      const newPath = path.join(finalDir, fileName);

      if (fs.existsSync(oldPath)) {
        try {
          fs.renameSync(oldPath, newPath);
        } catch (err: unknown) {
          if ((err as { code?: string })?.code !== 'EXDEV') throw err;
          fs.copyFileSync(oldPath, newPath);
          fs.unlinkSync(oldPath);
        }
      }
      return `${newFolder}/${fileName}`;
    };

    let result = contentStr;

    // 1. Jika konten berupa HTML (dari Quill)
    if (/<\/?[a-z][\s\S]*>/i.test(contentStr) || !contentStr.startsWith('{')) {
      const escapedFolder = oldFolder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`src=["'](${escapedFolder}[^"']+)["']`, 'gi');
      result = contentStr.replace(regex, (_match: string, url: string) => {
        const newUrl = moveImageFile(url);
        return `src="${newUrl}"`;
      });
    } else {
      // 2. Konten berupa JSON legacy
      try {
        const editorjsData = parseEditorJsContent(contentStr);
        (editorjsData.blocks as EditorJsImageBlock[]).forEach((block) => {
          if (block.type === 'image' && block.data?.file?.url) {
            block.data.file.url = moveImageFile(block.data.file.url);
          }
        });
        result = JSON.stringify(editorjsData);
      } catch {
        result = contentStr;
      }
    }

    if (deleteFileInFolder) {
      const deleteDir = path.join(process.cwd(), 'public' + deleteFileInFolder);

      if (fs.existsSync(deleteDir)) {
        const files = fs.readdirSync(deleteDir);

        files.forEach((file) => {
          const filePath = path.join(deleteDir, file);

          if (fs.lstatSync(filePath).isFile()) {
            fs.unlinkSync(filePath);
          }
        });
      }
    }

    return result;
  }

  async deleteUnusedImages(
    oldImage: string[],
    newImage: string[],
  ): Promise<string[]> {
    const publicDir = path.join(process.cwd(), 'public');
    const fileToDelete = (oldImage || []).filter(
      (oldPath) => !newImage.includes(oldPath),
    );

    await Promise.all(
      fileToDelete.map(async (dbPath) => {
        try {
          const fullPath = path.join(publicDir, dbPath);
          await ps.unlink(fullPath);
        } catch {
          // ignore
        }
      }),
    );

    return newImage;
  }

  async cleanupRemovedContentImages(
    oldContent: string,
    newContent: string,
  ): Promise<void> {
    if (!oldContent) return;

    const oldImages = extractContentImageUrls(oldContent);
    const newImages = new Set(extractContentImageUrls(newContent || ''));
    const toDelete = oldImages.filter((url) => !newImages.has(url));

    const publicDir = path.join(process.cwd(), 'public');
    await Promise.all(
      toDelete.map(async (url) => {
        try {
          const filePath = path.join(publicDir, url);
          if (fs.existsSync(filePath)) {
            await ps.unlink(filePath);
          }
        } catch {
          // ignore
        }
      }),
    );
  }
}
