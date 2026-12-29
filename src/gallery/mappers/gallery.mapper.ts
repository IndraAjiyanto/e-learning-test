import { noGallery } from 'src/entities/types/no-gallery';
import { GalleryUploadBody } from '../gallery.types';

const GALLERY_SLOTS: readonly noGallery[] = ['1', '2', '3', '4', '5', '6'];

export function extractUploadedGalleryImageUrl(
  body?: GalleryUploadBody | null,
): string | undefined {
  const uploaded = body?.uploadedImageUrls;
  if (!uploaded || uploaded.length === 0 || !uploaded[0]) {
    return undefined;
  }
  return uploaded[0];
}

export function extractGalleryErrorMessage(
  error: unknown,
  fallback: string,
): string {
  return (error instanceof Error ? error.message : null) || fallback;
}

export function extractGalleryRawErrorMessage(
  error: unknown,
  fallback: string,
): string {
  return error instanceof Error ? error.message : fallback;
}

export function buildCategoryRedirectUrl(categoryId?: string | null): string {
  return `/category/${categoryId}`;
}

/**
 * Layout halaman program memiliki 6 slot per kategori. Bila semua slot sudah
 * terisi, gambar tetap ditempatkan di slot 6 agar tetap tampil di carousel dan
 * `/dashboard/gallery`.
 */
export function pickNextGallerySlot(usedNos: Iterable<string>): noGallery {
  const usedSet = new Set(usedNos);
  return GALLERY_SLOTS.find((slot) => !usedSet.has(slot)) ?? '6';
}
