import {
  buildMyProgramRedirectUrl,
  buildPptEmbedInfo,
  buildSyllabusFileDownloadName,
  buildSyllabusPptDownloadFilename,
  extractSyllabusErrorMessage,
  formatMaterialBytes,
  formatVideoDuration,
  hasPassingQuizScore,
  isYoutubeUrl,
  parseSyllabusContent,
  parseSyllabusIsFinal,
  resolveQuizRemovalRedirectUrl,
  selectPptMaterial,
  toVideoEmbedUrl,
} from './syllabus.mapper';
import { Quiz } from 'src/entities/quiz.entity';

describe('syllabus.mapper', () => {
  describe('parseSyllabusContent', () => {
    it('mem-parse string JSON objek/array', () => {
      expect(parseSyllabusContent(' {"a":1} ')).toEqual({ a: 1 });
      expect(parseSyllabusContent('[1,2]')).toEqual([1, 2]);
    });

    it('mengembalikan teks ter-trim bila bukan JSON valid', () => {
      expect(parseSyllabusContent('{rusak')).toBe('{rusak');
      expect(parseSyllabusContent('  teks biasa  ')).toBe('teks biasa');
    });

    it('meneruskan objek dan mengembalikan null untuk nilai kosong', () => {
      const obj = { blocks: [] };
      expect(parseSyllabusContent(obj)).toBe(obj);
      expect(parseSyllabusContent('   ')).toBeNull();
      expect(parseSyllabusContent(undefined)).toBeNull();
      expect(parseSyllabusContent(null)).toBeNull();
    });
  });

  it('parseSyllabusIsFinal mengoersi boolean multipart', () => {
    expect(parseSyllabusIsFinal(true)).toBe(true);
    expect(parseSyllabusIsFinal('true')).toBe(true);
    expect(parseSyllabusIsFinal('false')).toBe(false);
    expect(parseSyllabusIsFinal(undefined)).toBe(false);
  });

  it('extractSyllabusErrorMessage memakai pesan error atau fallback', () => {
    expect(extractSyllabusErrorMessage(new Error('boom'), 'fb')).toBe('boom');
    expect(extractSyllabusErrorMessage({ message: 'obj' }, 'fb')).toBe('obj');
    expect(extractSyllabusErrorMessage(new Error(''), 'fb')).toBe('fb');
    expect(extractSyllabusErrorMessage('x', 'fb')).toBe('fb');
    expect(extractSyllabusErrorMessage(null, 'fb')).toBe('fb');
  });

  it('hasPassingQuizScore mendeteksi skor yang memenuhi minScore', () => {
    const passed = [
      { minScore: 70, scores: [{ score: 50 }, { score: '75' }] },
    ] as unknown as Quiz[];
    const failed = [
      { minScore: 70, scores: [{ score: 69 }] },
    ] as unknown as Quiz[];
    expect(hasPassingQuizScore(passed)).toBe(true);
    expect(hasPassingQuizScore(failed)).toBe(false);
    expect(hasPassingQuizScore(undefined)).toBe(false);
  });

  it('formatMaterialBytes memformat ukuran berkas', () => {
    expect(formatMaterialBytes(undefined)).toBe('');
    expect(formatMaterialBytes('abc')).toBe('');
    expect(formatMaterialBytes(512)).toBe('512 B');
    expect(formatMaterialBytes(2048)).toBe('2.0 KB');
    expect(formatMaterialBytes('3145728')).toBe('3.0 MB');
  });

  it('formatVideoDuration memformat durasi detik', () => {
    expect(formatVideoDuration(null)).toBe('');
    expect(formatVideoDuration('45')).toBe('45 detik');
    expect(formatVideoDuration('120')).toBe('2 menit');
    expect(formatVideoDuration('125')).toBe('2 m 5 s');
    expect(formatVideoDuration(' 0 ')).toBe('0');
    expect(formatVideoDuration('abc')).toBe('abc');
  });

  it('toVideoEmbedUrl & isYoutubeUrl mengenali tautan YouTube', () => {
    expect(toVideoEmbedUrl('https://youtu.be/abcdefghijk')).toBe(
      'https://www.youtube.com/embed/abcdefghijk?autoplay=1&mute=1&enablejsapi=1&rel=0',
    );
    expect(toVideoEmbedUrl(' https://vimeo.com/1 ')).toBe(
      'https://vimeo.com/1',
    );
    expect(isYoutubeUrl('https://www.youtube.com/watch?v=abcdefghijk')).toBe(
      true,
    );
    expect(isYoutubeUrl('https://vimeo.com/1')).toBe(false);
    expect(isYoutubeUrl(null)).toBe(false);
  });

  it('buildPptEmbedInfo mengonversi link Google Slides & file lokal', () => {
    expect(
      buildPptEmbedInfo('https://docs.google.com/presentation/d/e/X/pub?start'),
    ).toEqual({
      embedUrl: 'https://docs.google.com/presentation/d/e/X/pubembed?start',
      isGoogleSlides: true,
      isLocalFile: false,
    });
    expect(buildPptEmbedInfo('/uploads/a.pptx')).toEqual({
      embedUrl: '/uploads/a.pptx',
      isGoogleSlides: false,
      isLocalFile: true,
    });
    expect(
      buildPptEmbedInfo('https://cdn.example.com/a.pptx').isLocalFile,
    ).toBe(false);
  });

  it('selectPptMaterial memilih materi sesuai id atau fallback pertama', () => {
    const list = [{ id: 'a' }, { id: 'b' }];
    expect(selectPptMaterial(list, 'b')).toEqual({ id: 'b' });
    expect(selectPptMaterial(list, 'zzz')).toEqual({ id: 'a' });
    expect(selectPptMaterial(list, undefined)).toEqual({ id: 'a' });
    expect(selectPptMaterial([], 'a')).toBeNull();
  });

  it('membentuk nama file unduhan materi silabus', () => {
    expect(
      buildSyllabusPptDownloadFilename({
        title: 'Slide',
        originalFileName: 'deck.pptx',
      }),
    ).toBe('deck.pptx');
    expect(
      buildSyllabusPptDownloadFilename({
        title: 'Slide',
        originalFileName: 'deck',
      }),
    ).toBe('deck.pptx');
    expect(
      buildSyllabusPptDownloadFilename({
        title: '',
        originalFileName: undefined,
      }),
    ).toBe('materi-silabus.pptx');
    expect(buildSyllabusFileDownloadName({ originalFileName: 'a.pdf' })).toBe(
      'a.pdf',
    );
    expect(buildSyllabusFileDownloadName({})).toBe('materi-silabus');
  });

  it('buildMyProgramRedirectUrl membentuk URL program saya', () => {
    expect(buildMyProgramRedirectUrl('u1', 'c1')).toBe(
      '/program/myProgram/u1?courseId=c1',
    );
  });

  it('resolveQuizRemovalRedirectUrl memprioritaskan referer detail program admin', () => {
    const referer = 'http://localhost/program/detail/program/admin/c1';
    expect(resolveQuizRemovalRedirectUrl(referer, 's1')).toBe(referer);
    expect(resolveQuizRemovalRedirectUrl('http://localhost/x', 's1')).toBe(
      '/syllabus/s1',
    );
    expect(resolveQuizRemovalRedirectUrl(undefined, undefined)).toBe(
      '/program',
    );
  });
});
