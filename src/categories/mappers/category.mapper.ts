import { BadRequestException } from '@nestjs/common';
import {
  CategoryImageDimensionOptions,
  CategoryImageValidationOptions,
  CategoryUploadFiles,
  CategoryUploadedFilesMap,
} from '../categories.types';

export const CATEGORY_UPLOAD_FOLDER = 'category';

export const CATEGORY_IMAGE_OPTIONS: CategoryImageValidationOptions = {
  maxSize: 5 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/svg+xml'],
};

export const CATEGORY_ICON_DIMENSIONS: CategoryImageDimensionOptions = {
  minWidth: 1000,
  maxWidth: 2000,
  minHeight: 1000,
  maxHeight: 2000,
};

export function extractCategoryFiles(
  files?: CategoryUploadedFilesMap | null,
): CategoryUploadFiles {
  return {
    iconFile: files?.icon?.[0],
    heroFile: files?.hero_section_image?.[0],
  };
}

export function parseCourseTypeIds(val: unknown, required: boolean): string[] {
  let ids: string[] = [];
  if (Array.isArray(val)) {
    ids = val
      .map(String)
      .map((s) => s.trim())
      .filter(Boolean);
  } else if (typeof val === 'string' && val.trim().length > 0) {
    ids = [val.trim()];
  }
  if (required && ids.length === 0) {
    throw new BadRequestException('Please select at least one program type.');
  }
  return ids;
}

export function validateCategoryCaption(text: unknown, required: boolean) {
  if (!required) return;
  if (!text) {
    throw new BadRequestException('Caption is required.');
  }
  if (typeof text === 'object' && text !== null) {
    const textObj = text as Record<string, unknown>;
    for (const lang of ['id', 'en', 'ja']) {
      const val = typeof textObj[lang] === 'string' ? textObj[lang].trim() : '';
      if (!val) {
        const langLabel =
          lang === 'id' ? 'Indonesian' : lang === 'en' ? 'English' : 'Japanese';
        throw new BadRequestException(`Caption (${langLabel}) is required.`);
      }
    }
  }
}

export function validateCategoryContact(contact: unknown, required: boolean) {
  if (!required) return;
  const val = typeof contact === 'string' ? contact.trim() : '';
  if (!val) {
    throw new BadRequestException('Contact is required.');
  }
  if (!/^[0-9+\-\s]+$/.test(val)) {
    throw new BadRequestException('Contact must be a valid phone number.');
  }
}

// Nomor urut (1..N) untuk mengurutkan kategori di navbar user. Nilainya
// dikirim form sebagai string (multipart, tanpa global ValidationPipe), jadi
// di-coerce di sini. `required` = wajib saat create.
export function parseCategoryOrderNo(
  value: unknown,
  required: boolean,
): number | undefined {
  if (value === undefined || value === null || value === '') {
    if (required) {
      throw new BadRequestException('Category order number is required.');
    }
    return undefined;
  }

  const no = Number(value);
  if (!Number.isInteger(no) || no < 1) {
    throw new BadRequestException(
      'Category order number must be a positive integer.',
    );
  }
  return no;
}

export function normalizeCategoryName(
  name: string | undefined | null,
  emptyMessage: string,
): string {
  const normalizedName = (name ?? '').trim().replace(/\s+/g, ' ');
  if (!normalizedName) {
    throw new BadRequestException(emptyMessage);
  }
  return normalizedName;
}

// Form selalu mengirim name_en/name_ja (bisa berupa string kosong). Jadikan
// null supaya kolom nullable tetap bersih dan helper view yang membaca
// nameByLang tidak pernah bertemu '' — fallback ke `name` memakai falsy.
export function normalizeCategoryLangNames(data: {
  name_en?: string | null;
  name_ja?: string | null;
}) {
  data.name_en = data.name_en?.trim() || null;
  data.name_ja = data.name_ja?.trim() || null;
}

export function formatCategoryWhatsappContact(contact?: string | null): string {
  return (contact ?? '').replace(/^0/, '62');
}

export function isJapanSpecialProgram(name?: string | null): boolean {
  return Boolean(
    name && (name.toLowerCase().includes('japan') || name === 'LPK'),
  );
}

export function buildOrderNumbers(
  count: number,
  includeNextSlot: boolean,
): number[] {
  const length = includeNextSlot ? count + 1 : Math.max(count, 1);
  return Array.from({ length }, (_, i) => i + 1);
}

export function parseCategoryIdList(rawIds: unknown): string[] {
  const normalizeArray = (items: unknown[]): string[] => {
    const flattened = items.flatMap((item) =>
      typeof item === 'string' && item.includes(',') ? item.split(',') : item,
    );
    return Array.from(
      new Set(
        flattened.map((s) => String(s).trim()).filter((s) => s.length > 0),
      ),
    );
  };

  if (Array.isArray(rawIds)) {
    return normalizeArray(rawIds);
  }

  if (typeof rawIds === 'string' && rawIds.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawIds);
      if (Array.isArray(parsed)) {
        return normalizeArray(parsed);
      }
    } catch {
      // Fallback ke parsing comma-separated string.
    }

    return Array.from(
      new Set(
        rawIds
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0),
      ),
    );
  }

  return [];
}

export function extractCategoryErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) {
      return message;
    }
  }
  return fallback;
}
