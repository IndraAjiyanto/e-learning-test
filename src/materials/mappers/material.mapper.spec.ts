import * as path from 'node:path';
import {
  buildDeleteFileCandidates,
  buildLocalDownloadCandidates,
  buildMaterialSafeDownloadFilename,
  buildSyllabusSlotExistsMessage,
  extractMaterialErrorMessage,
  extractUploadedFileUrl,
  normalizeGoogleSlidesExportUrl,
  parseMaterialFileType,
  resolveMaterialRedirectPath,
  resolvePublishedPptLink,
  resolveStaticViewerFilePath,
  validateGoogleSlidesDownloadUrl,
} from './material.mapper';

describe('material.mapper', () => {
  describe('extractUploadedFileUrl', () => {
    it('mengambil URL pertama dari body.uploadedFileUrls', () => {
      expect(
        extractUploadedFileUrl({
          uploadedFileUrls: ['/asset/material/pdf/doc.pdf'],
        }),
      ).toBe('/asset/material/pdf/doc.pdf');
    });

    it('mengembalikan string kosong bila body tidak valid atau kosong', () => {
      expect(extractUploadedFileUrl(null)).toBe('');
      expect(extractUploadedFileUrl({})).toBe('');
      expect(extractUploadedFileUrl({ uploadedFileUrls: [123] })).toBe('');
    });
  });

  describe('extractMaterialErrorMessage', () => {
    it('mengambil pesan dari instance Error atau fallback', () => {
      expect(
        extractMaterialErrorMessage(new Error('Custom error'), 'Fallback'),
      ).toBe('Custom error');
      expect(extractMaterialErrorMessage(new Error(''), 'Fallback')).toBe(
        'Fallback',
      );
      expect(extractMaterialErrorMessage('raw', 'Fallback')).toBe('Fallback');
    });
  });

  describe('parseMaterialFileType & buildSyllabusSlotExistsMessage', () => {
    it('memvalidasi tipe berkas yang didukung', () => {
      expect(parseMaterialFileType('pdf')).toBe('pdf');
      expect(parseMaterialFileType('ppt')).toBe('ppt');
      expect(parseMaterialFileType('video')).toBe('video');
      expect(parseMaterialFileType('zip')).toBeNull();
      expect(parseMaterialFileType(null)).toBeNull();
    });

    it('menyusun pesan batas slot syllabus sesuai label jenis berkas', () => {
      expect(buildSyllabusSlotExistsMessage('pdf')).toContain('Materi PDF');
      expect(buildSyllabusSlotExistsMessage('ppt')).toContain('Materi PPT');
      expect(buildSyllabusSlotExistsMessage('video')).toContain('Materi Video');
    });
  });

  describe('validateGoogleSlidesDownloadUrl', () => {
    it('meloloskan URL Google Slides yang valid', () => {
      const url = 'https://docs.google.com/presentation/d/abc123/edit';
      expect(validateGoogleSlidesDownloadUrl(`  ${url}  `)).toBe(url);
    });

    it('menolak URL kosong atau bukan domain Google Slides', () => {
      expect(() => validateGoogleSlidesDownloadUrl('   ')).toThrow(
        'Please enter a Google Slides download URL.',
      );
      expect(() =>
        validateGoogleSlidesDownloadUrl('https://example.com/slides.pptx'),
      ).toThrow('Download URL must be a valid Google Slides link');
    });
  });

  describe('resolvePublishedPptLink', () => {
    it('mengembalikan string kosong saat link tidak diisi', () => {
      expect(resolvePublishedPptLink('')).toBe('');
      expect(resolvePublishedPptLink(undefined)).toBe('');
    });

    it('meloloskan link Google Slides /pub dan /embed', () => {
      const pubUrl =
        'https://docs.google.com/presentation/d/e/2PACX-123/pub?start=false';
      const embedUrl =
        'https://docs.google.com/presentation/d/e/2PACX-123/embed?start=false';
      expect(resolvePublishedPptLink(pubUrl)).toBe(pubUrl);
      expect(resolvePublishedPptLink(embedUrl)).toBe(embedUrl);
    });

    it('menolak link Google Slides yang belum dipublish ke web', () => {
      expect(() =>
        resolvePublishedPptLink(
          'https://docs.google.com/presentation/d/abc123/edit',
        ),
      ).toThrow('Please use a published Google Slides URL');
    });
  });

  describe('normalizeGoogleSlidesExportUrl', () => {
    it('mengubah URL edit/share Google Slides menjadi /export/pptx', () => {
      expect(
        normalizeGoogleSlidesExportUrl(
          'https://docs.google.com/presentation/d/slideId123/edit?usp=sharing',
        ),
      ).toBe('https://docs.google.com/presentation/d/slideId123/export/pptx');
    });

    it('mempertahankan URL yang sudah berupa /export/pptx atau /d/e/', () => {
      const exportUrl =
        'https://docs.google.com/presentation/d/slideId123/export/pptx';
      const publishedIdUrl =
        'https://docs.google.com/presentation/d/e/2PACX-xyz/pub';
      expect(normalizeGoogleSlidesExportUrl(exportUrl)).toBe(exportUrl);
      expect(normalizeGoogleSlidesExportUrl(publishedIdUrl)).toBe(
        publishedIdUrl,
      );
    });
  });

  describe('buildMaterialSafeDownloadFilename', () => {
    it('mempertahankan originalFileName bila sudah berekstensi sesuai', () => {
      expect(
        buildMaterialSafeDownloadFilename({
          fileType: 'pdf',
          title: 'Bab 1',
          originalFileName: 'bab-1.pdf',
        }),
      ).toBe('bab-1.pdf');

      expect(
        buildMaterialSafeDownloadFilename({
          fileType: 'ppt',
          title: 'Slide 1',
          originalFileName: 'slide-1.pptx',
        }),
      ).toBe('slide-1.pptx');
    });

    it('menambahkan ekstensi default dari title atau fallback saat originalFileName belum lengkap', () => {
      expect(
        buildMaterialSafeDownloadFilename({
          fileType: 'pdf',
          title: '',
          originalFileName: undefined,
        }),
      ).toBe('materi-pdf.pdf');

      expect(
        buildMaterialSafeDownloadFilename({
          fileType: 'ppt',
          title: 'Pengenalan NestJS',
          originalFileName: undefined,
        }),
      ).toBe('Pengenalan NestJS.pptx');
    });
  });

  describe('resolveMaterialRedirectPath', () => {
    it('mengarahkan ke syllabus bila materi milik syllabus, atau ke session', () => {
      expect(
        resolveMaterialRedirectPath({
          syllabus: { id: 'syl-9' },
          session: { id: 'ses-1' },
        }),
      ).toBe('/syllabus/syl-9');
      expect(resolveMaterialRedirectPath({ session: { id: 'ses-2' } })).toBe(
        '/session/ses-2',
      );
    });
  });

  describe('path resolution helpers', () => {
    const cwd = path.join('D:', 'workspace');

    it('menyusun kandidat lokasi unduhan lokal', () => {
      expect(buildLocalDownloadCandidates('/asset/doc.pdf', cwd)).toEqual([
        path.join(cwd, 'asset/doc.pdf'),
        path.join(cwd, 'uploads', 'asset/doc.pdf'),
        path.join(cwd, 'public', 'asset/doc.pdf'),
      ]);
    });

    it('menyusun kandidat penghapusan berkas lokal dan mengabaikan URL eksternal', () => {
      expect(
        buildDeleteFileCandidates('https://cdn.example.com/a.pdf', cwd),
      ).toEqual([]);
      expect(
        buildDeleteFileCandidates('/asset/material/pdf/a.pdf', cwd),
      ).toEqual([path.join(cwd, 'public', 'asset/material/pdf/a.pdf')]);
      expect(buildDeleteFileCandidates('/uploads/pdf/a.pdf', cwd)).toEqual([
        path.join(cwd, 'uploads/pdf/a.pdf'),
        path.join(cwd, 'public', 'uploads/pdf/a.pdf'),
      ]);
    });

    it('memetakan path static viewer dan men-decode URI', () => {
      expect(
        resolveStaticViewerFilePath(
          '/asset/material/pdf/my%20doc.pdf?v=1',
          cwd,
        ),
      ).toBe(path.join(cwd, 'public', 'asset', 'material/pdf/my doc.pdf'));
      expect(
        resolveStaticViewerFilePath('https://example.com/doc.pdf', cwd),
      ).toBeNull();
    });
  });
});
