import { capabilitiesFor } from 'src/courses/program-type';
import { Course } from 'src/entities/course.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import {
  PortfolioCreateBody,
  PortfolioPanelCourse,
  PortfolioPanelItem,
  PortfolioQuizRef,
  PortfolioScoreRef,
  PortfolioSyllabusRef,
  PortfolioUpdateBody,
  PortfolioUploadBody,
} from '../portfolios.types';

export const PORTFOLIO_TEMP_FOLDER = '/asset/portfolio/temp';
export const PORTFOLIO_CONTENT_FOLDER = '/asset/portfolio/isi';

/**
 * Tab Portfolio sekarang dimuat per program, jadi halaman tujuan wajib
 * membawa `courseId` program yang sedang dibuka. Tanpa itu setiap penyimpanan
 * melempar student kembali ke program pertama yang ia ikuti, bukan ke
 * program tempat ia sedang menyunting.
 */
export function buildPortfolioRedirectUrl(
  courseId?: string,
  isFromProfile?: boolean,
): string {
  if (isFromProfile || !courseId) {
    return '/users/profile?tab=portfolio';
  }
  return `/users/profile?tab=course-portfolio&courseId=${encodeURIComponent(courseId)}`;
}

export function buildRemoveRedirectUrl(
  courseId: string,
  isPrivileged: boolean,
): string {
  if (isPrivileged) {
    return `/program/detail/program/admin/${courseId}`;
  }
  return buildPortfolioRedirectUrl(courseId);
}

export function isPrivilegedPortfolioRole(role?: string): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isFromProfileCreate(
  body: PortfolioCreateBody,
  queryFrom?: unknown,
  paramCourseId?: string,
): boolean {
  return (
    body.from === 'portfolio' ||
    queryFrom === 'portfolio' ||
    (!body.fromCourse && !paramCourseId)
  );
}

export function isFromProfileUpdate(
  body: PortfolioUpdateBody,
  queryFrom?: unknown,
): boolean {
  return body.from === 'portfolio' || queryFrom === 'portfolio';
}

export function extractUploadedImageUrls(body?: PortfolioUploadBody): string[] {
  return Array.isArray(body?.uploadedImageUrls) ? body.uploadedImageUrls : [];
}

export function extractFirstUploadedImageUrl(
  body?: PortfolioUploadBody,
): string | undefined {
  return body?.uploadedImageUrls?.[0];
}

export function extractFirstUploadedAudioUrl(
  body?: PortfolioUploadBody,
): string | undefined {
  return body?.uploadedAudioUrls?.[0];
}

/**
 * Gambar lama yang dipertahankan dikirim lewat `keepImages`, bukan `image`:
 * nama `image` dipakai juga oleh berkas yang diunggah, dan pada multipart
 * keduanya bertabrakan. `image` tetap dibaca sebagai cadangan untuk pemanggil
 * lama.
 */
export function extractKeptImages(
  body: PortfolioUpdateBody,
  dtoImage?: string[],
): string[] {
  const rawKeep = body.keepImages ?? body['keepImages[]'] ?? dtoImage ?? [];
  return (Array.isArray(rawKeep) ? rawKeep : [rawKeep]).filter(
    (url): url is string => typeof url === 'string' && url.length > 0,
  );
}

export function extractPortfolioErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

/**
 * Bentuk program yang dikirim ke panel Portfolio.
 *
 * Dipetakan eksplisit, bukan spreading entity, karena island JSON ini
 * dikirim ke semua student yang mengikuti program itu.
 */
export function mapCourseForPanel(course: Course): PortfolioPanelCourse {
  return {
    id: course.id,
    name: course.name,
    startEnd: course.startEnd,
    month: course.month,
    // Dibutuhkan oleh panel Portfolio untuk menentukan syarat tambahan
    // create: bootcamp dan lpk wajib menyelesaikan final assignment juga.
    programType: course.programType || 'bootcamp',
    hasScheduleAndLocation: capabilitiesFor(course.programType)
      .hasScheduleAndLocation,
    category: course.category
      ? { id: course.category.id, name: course.category.name }
      : null,
    courseType: course.courseType
      ? { id: course.courseType.id, name: course.courseType.nameClassesType }
      : null,
    technologies: (course.technologies || []).map((tech) => ({
      id: tech.id,
      name: tech.name,
      svg: tech.svg,
      imgUrl: tech.imgUrl,
    })),
  };
}

export function mapPortfolioItemForPanel(
  item: Portofolios,
  currentUserId?: string,
): PortfolioPanelItem {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    link: item.link,
    content: item.content,
    contentHtml: item.contentHtml,
    image: item.image,
    createdAt: item.createdAt,
    user: item.user,
    course: item.course ? mapCourseForPanel(item.course) : null,
    // Ditentukan di server dari user yang sedang login, bukan dari kiriman
    // peramban.
    isMine: Boolean(currentUserId) && item.user?.id === currentUserId,
  };
}

export function selectQuizSyllabus(
  syllabuses: PortfolioSyllabusRef[],
): PortfolioSyllabusRef | null {
  if (syllabuses.length === 0) {
    return null;
  }
  const finalSyllabus =
    syllabuses.find((s) => s.isFinal) || syllabuses[syllabuses.length - 1];
  if (finalSyllabus.quiz?.length) {
    return finalSyllabus;
  }
  return (
    [...syllabuses].reverse().find((s) => (s.quiz?.length ?? 0) > 0) || null
  );
}

export function hasPassedQuizSet(
  quizzes: PortfolioQuizRef[],
  userScores: PortfolioScoreRef[],
): boolean {
  return quizzes.every((quiz) => {
    const minScore = quiz.minScore ?? 80;
    const matchingScores = userScores.filter((sc) => sc.quiz?.id === quiz.id);
    if (matchingScores.length === 0) {
      return false;
    }
    const bestScore = Math.max(...matchingScores.map((sc) => Number(sc.score)));
    return bestScore >= minScore;
  });
}

/**
 * Mengembalikan isi EditorJS dalam bentuk objek dengan array `blocks`.
 * Teks polos (atau apa pun yang bukan JSON) dibungkus menjadi satu blok
 * paragraph agar isi student tidak hilang diam-diam.
 */
export function parseEditorJsContent(isi: string): {
  blocks: unknown[];
  [key: string]: unknown;
} {
  const text = typeof isi === 'string' ? isi : '';

  try {
    const parsed = JSON.parse(text) as unknown;
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      Array.isArray((parsed as { blocks?: unknown }).blocks)
    ) {
      return parsed as { blocks: unknown[]; [key: string]: unknown };
    }
  } catch {
    // Bukan JSON. Teks polosnya dibungkus menjadi satu blok paragraph di bawah.
  }

  return {
    time: Date.now(),
    blocks: text.trim() ? [{ type: 'paragraph', data: { text } }] : [],
  };
}

export function extractContentImageUrls(content: string): string[] {
  if (!content) {
    return [];
  }
  const urls: string[] = [];
  const regex = /src=["'](\/asset\/portfolio\/isi\/[^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    urls.push(match[1]);
  }
  return urls;
}
