import { Material } from 'src/entities/materials.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { PptEmbedInfo } from '../syllabus.types';

export const SYLLABUS_PPTX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export const SYLLABUS_LOCKED_MESSAGE =
  'Selesaikan kuis pada silabus sebelumnya terlebih dahulu.';

const PROGRAM_ADMIN_DETAIL_PATH = '/program/detail/program/admin/';

const YOUTUBE_ID_PATTERN =
  /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/;

/**
 * Normalisasi field `content` silabus dari form (string JSON / teks biasa /
 * objek). Mengembalikan `null` bila kosong agar pemanggil bisa membedakan
 * "tidak diisi" dari "diisi".
 */
export function parseSyllabusContent(content: unknown): object | string | null {
  if (typeof content === 'string' && content.trim()) {
    const trimmed = content.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return JSON.parse(trimmed) as object;
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }
  if (content && typeof content === 'object') {
    return content;
  }
  return null;
}

/** Koersi boolean `isFinal` dari body JSON maupun multipart/urlencoded. */
export function parseSyllabusIsFinal(value: unknown): boolean {
  return value === true || String(value) === 'true';
}

export function extractSyllabusErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) {
      return message;
    }
  }
  return fallback;
}

/** Silabus dianggap selesai bila ada skor yang memenuhi `minScore` kuisnya. */
export function hasPassingQuizScore(quizzes?: Quiz[] | null): boolean {
  return (quizzes || []).some((quiz) => {
    const minScore = quiz.minScore ?? 0;
    return (quiz.scores || []).some((score) => Number(score.score) >= minScore);
  });
}

export function formatMaterialBytes(bytes?: number | string | null): string {
  if (!bytes) return '';
  const num = Number(bytes);
  if (isNaN(num) || num <= 0) return '';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatVideoDuration(val?: string | null): string {
  if (!val) return '';
  const trimmed = val.trim();
  const num = parseInt(trimmed, 10);
  if (isNaN(num) || num <= 0) return trimmed;
  if (num < 60) return `${num} detik`;
  const m = Math.floor(num / 60);
  const s = num % 60;
  return s > 0 ? `${m} m ${s} s` : `${m} menit`;
}

export function toVideoEmbedUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  const ytMatch = trimmed.match(YOUTUBE_ID_PATTERN);
  if (ytMatch && ytMatch[1]) {
    return `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&mute=1&enablejsapi=1&rel=0`;
  }
  return trimmed;
}

export function isYoutubeUrl(url?: string | null): boolean {
  return !!(url && (url.includes('youtube.com') || url.includes('youtu.be')));
}

/** Konversi link Google Slides `/pub?` ke `/pubembed?` + deteksi file lokal. */
export function buildPptEmbedInfo(fileUrl: string): PptEmbedInfo {
  const isGoogleSlides = fileUrl.includes('docs.google.com/presentation');
  const embedUrl = isGoogleSlides
    ? fileUrl.replace('/pub?', '/pubembed?')
    : fileUrl;
  const isLocalFile = !isGoogleSlides && fileUrl.startsWith('/');
  return { embedUrl, isGoogleSlides, isLocalFile };
}

export function selectPptMaterial<T extends { id: string }>(
  pptList: T[],
  materialId?: string,
): T | null {
  return (
    (materialId && pptList.find((m) => m.id === materialId)) ||
    pptList[0] ||
    null
  );
}

export function buildSyllabusPptDownloadFilename(
  material: Pick<Material, 'title' | 'originalFileName'>,
): string {
  const defaultBase = material.title || 'materi-silabus';
  return material.originalFileName &&
    material.originalFileName.endsWith('.pptx')
    ? material.originalFileName
    : `${material.originalFileName || defaultBase}.pptx`;
}

export function buildSyllabusFileDownloadName(
  material: Pick<Material, 'originalFileName'>,
): string {
  return material.originalFileName || 'materi-silabus';
}

export function buildSyllabusLearnPath(syllabusId: string): string {
  return `/syllabus/learn/${syllabusId}`;
}

export function buildMyProgramRedirectUrl(
  userId: string,
  courseId: string,
): string {
  return `/program/myProgram/${userId}?courseId=${courseId}`;
}

/**
 * Tujuan redirect setelah quiz dihapus: kembali ke halaman detail program
 * admin bila asalnya dari sana, jika tidak ke detail silabus / daftar program.
 */
export function resolveQuizRemovalRedirectUrl(
  referer: string | undefined,
  syllabusId: string | undefined,
): string {
  if (referer && referer.includes(PROGRAM_ADMIN_DETAIL_PATH)) {
    return referer;
  }
  if (syllabusId) {
    return `/syllabus/${syllabusId}`;
  }
  return '/program';
}
