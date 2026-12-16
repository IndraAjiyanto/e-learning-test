import { Injectable, BadRequestException } from '@nestjs/common';
import { imageSize } from 'image-size';

@Injectable()
export class UploadService {
  validateImageDimensions(
    file: Express.Multer.File,
    options: {
      minWidth: number;
      maxWidth: number;
      minHeight: number;
      maxHeight: number;
    },
  ) {
    if (!file) {
      throw new BadRequestException('No image uploaded');
    }

    if (!file.mimetype.match(/^image\/(jpg|jpeg|png)$/)) {
      throw new BadRequestException('Only JPG, JPEG, or PNG files are allowed');
    }
    let width: number | undefined;
    let height: number | undefined;

    try {
      const dimensions = imageSize(file.buffer);
      width = dimensions.width;
      height = dimensions.height;
    } catch {
      // Menangkap error jika file korup atau bukan gambar asli
      throw new BadRequestException('Invalid or corrupted image file');
    }

    if (!width || !height) {
      throw new BadRequestException('Could not determine image dimensions');
    }

    if (
      width < options.minWidth ||
      width > options.maxWidth ||
      height < options.minHeight ||
      height > options.maxHeight
    ) {
      throw new BadRequestException(
        `Image dimensions must be between ${options.minWidth}–${options.maxWidth}px (width) and ${options.minHeight}–${options.maxHeight}px (height)`,
      );
    }
  }
}
