import {
  buildCategoryRedirectUrl,
  extractGalleryErrorMessage,
  extractGalleryRawErrorMessage,
  extractUploadedGalleryImageUrl,
  pickNextGallerySlot,
} from './gallery.mapper';

describe('gallery.mapper', () => {
  describe('extractUploadedGalleryImageUrl', () => {
    it('returns the first uploaded image URL when present', () => {
      expect(
        extractUploadedGalleryImageUrl({
          uploadedImageUrls: ['/uploads/program/a.png', '/uploads/b.png'],
        }),
      ).toBe('/uploads/program/a.png');
    });

    it('returns undefined when missing or empty', () => {
      expect(extractUploadedGalleryImageUrl(undefined)).toBeUndefined();
      expect(extractUploadedGalleryImageUrl(null)).toBeUndefined();
      expect(extractUploadedGalleryImageUrl({})).toBeUndefined();
      expect(
        extractUploadedGalleryImageUrl({ uploadedImageUrls: [] }),
      ).toBeUndefined();
      expect(
        extractUploadedGalleryImageUrl({ uploadedImageUrls: [''] }),
      ).toBeUndefined();
    });
  });

  describe('extractGalleryErrorMessage', () => {
    it('returns error message for Error instances with non-empty message', () => {
      expect(
        extractGalleryErrorMessage(new Error('DB failed'), 'Fallback'),
      ).toBe('DB failed');
    });

    it('returns fallback for empty Error message or non-Error values', () => {
      expect(extractGalleryErrorMessage(new Error(''), 'Fallback')).toBe(
        'Fallback',
      );
      expect(extractGalleryErrorMessage('boom', 'Fallback')).toBe('Fallback');
      expect(extractGalleryErrorMessage(null, 'Fallback')).toBe('Fallback');
    });
  });

  describe('extractGalleryRawErrorMessage', () => {
    it('returns empty string if Error has empty message', () => {
      expect(extractGalleryRawErrorMessage(new Error(''), 'Unknown')).toBe('');
    });

    it('returns fallback for non-Error values', () => {
      expect(extractGalleryRawErrorMessage('err', 'Unknown')).toBe('Unknown');
    });
  });

  describe('buildCategoryRedirectUrl', () => {
    it('formats category redirect URL matching legacy template literal behavior', () => {
      expect(buildCategoryRedirectUrl('cat-1')).toBe('/category/cat-1');
      expect(buildCategoryRedirectUrl('')).toBe('/category/');
      expect(buildCategoryRedirectUrl(undefined)).toBe('/category/undefined');
    });
  });

  describe('pickNextGallerySlot', () => {
    it('returns the first free slot between 1 and 6', () => {
      expect(pickNextGallerySlot([])).toBe('1');
      expect(pickNextGallerySlot(['1', '3'])).toBe('2');
      expect(pickNextGallerySlot(['1', '2', '3', '4', '5'])).toBe('6');
    });

    it('falls back to slot 6 when all 6 slots are occupied', () => {
      expect(pickNextGallerySlot(['1', '2', '3', '4', '5', '6'])).toBe('6');
    });
  });
});
