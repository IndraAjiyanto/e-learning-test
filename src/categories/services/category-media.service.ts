import { BadRequestException, Injectable } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';
import { imageSize } from 'image-size';
import {
  CategoryImageDimensionOptions,
  CategoryImageValidationOptions,
  CategoryUploadFiles,
} from '../categories.types';
import {
  CATEGORY_ICON_DIMENSIONS,
  CATEGORY_IMAGE_OPTIONS,
  CATEGORY_UPLOAD_FOLDER,
} from '../mappers/category.mapper';

export interface SavedCategoryUploads {
  iconUrl?: string;
  heroUrl?: string;
  savedUrls: string[];
}

@Injectable()
export class CategoryMediaService {
  async deleteFile(url: string) {
    if (!url) return;

    try {
      const filePath = path.join(process.cwd(), 'public', url);
      await fs.unlink(filePath);
    } catch {
      // ignore
    }
  }

  async deleteFiles(urls: Array<string | null | undefined>) {
    await Promise.all(
      urls
        .filter((url): url is string => Boolean(url))
        .map((url) => this.deleteFile(url)),
    );
  }

  validateImage(
    file: Express.Multer.File,
    options: CategoryImageValidationOptions,
  ) {
    if (!file || file.size === 0) return;

    if (options.maxSize && file.size > options.maxSize) {
      throw new BadRequestException(
        `File size too large. Maximum ${(options.maxSize / 1024 / 1024).toFixed(0)}MB`,
      );
    }

    if (options.allowedTypes && !options.allowedTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        `File type not allowed. Only: ${options.allowedTypes.join(', ')}`,
      );
    }
  }

  validateImageDimensions(
    file: Express.Multer.File,
    options: CategoryImageDimensionOptions,
  ) {
    if (!file || file.size === 0) return;

    try {
      const dimensions = imageSize(file.buffer);

      if (!dimensions.width || !dimensions.height) {
        throw new BadRequestException('Could not determine image dimensions');
      }

      if (
        dimensions.width < options.minWidth ||
        dimensions.width > options.maxWidth ||
        dimensions.height < options.minHeight ||
        dimensions.height > options.maxHeight
      ) {
        throw new BadRequestException(
          `Image dimensions ${dimensions.width}x${dimensions.height}px. Required: ${options.minWidth}x${options.minHeight} to ${options.maxWidth}x${options.maxHeight} pixels`,
        );
      }
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('Invalid or corrupted image file');
    }
  }

  validateCategoryUploads(files: CategoryUploadFiles) {
    const { iconFile, heroFile } = files;

    if (iconFile && iconFile.size > 0) {
      this.validateImage(iconFile, CATEGORY_IMAGE_OPTIONS);

      if (!iconFile.mimetype.includes('svg')) {
        this.validateImageDimensions(iconFile, CATEGORY_ICON_DIMENSIONS);
      }
    }

    if (heroFile && heroFile.size > 0) {
      this.validateImage(heroFile, CATEGORY_IMAGE_OPTIONS);
    }
  }

  async saveFile(file: Express.Multer.File, folder: string): Promise<string> {
    const uploadDir = path.join(process.cwd(), 'public', 'asset', folder);

    await fs.mkdir(uploadDir, { recursive: true });

    const timestamp = Date.now();
    const randomString = Math.random().toString(36).substring(2, 15);
    const fileExtension = path.extname(file.originalname);
    const filename = `${timestamp}-${randomString}${fileExtension}`;
    const filePath = path.join(uploadDir, filename);

    await fs.writeFile(filePath, file.buffer);

    return `/asset/${folder}/${filename}`;
  }

  async saveCategoryUploads(
    files: CategoryUploadFiles,
  ): Promise<SavedCategoryUploads> {
    const { iconFile, heroFile } = files;
    const savedUrls: string[] = [];
    let iconUrl: string | undefined;
    let heroUrl: string | undefined;

    try {
      if (iconFile && iconFile.size > 0) {
        iconUrl = await this.saveFile(iconFile, CATEGORY_UPLOAD_FOLDER);
        savedUrls.push(iconUrl);
      }

      if (heroFile && heroFile.size > 0) {
        heroUrl = await this.saveFile(heroFile, CATEGORY_UPLOAD_FOLDER);
        savedUrls.push(heroUrl);
      }

      return { iconUrl, heroUrl, savedUrls };
    } catch (error) {
      await this.deleteFiles(savedUrls);
      throw error;
    }
  }
}
