import * as path from 'node:path';
import {
  FILE_TYPE_LABEL,
  FileType,
  Material,
} from 'src/entities/materials.entity';

const GOOGLE_SLIDES_BASE_PATTERN =
  /^https:\/\/docs\.google\.com\/presentation\//;
const GOOGLE_SLIDES_DOC_ID_PATTERN = /\/presentation\/d\/(?!e\/)([^/?#]+)/;

export function extractUploadedFileUrl(body: unknown): string {
  if (!body || typeof body !== 'object') {
    return '';
  }
  const uploadedUrls = (body as { uploadedFileUrls?: unknown })
    .uploadedFileUrls;
  if (!Array.isArray(uploadedUrls)) {
    return '';
  }
  const first: unknown = uploadedUrls[0];
  return typeof first === 'string' ? first : '';
}

export function extractMaterialErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function parseMaterialFileType(
  jenisFile?: string | null,
): FileType | null {
  if (jenisFile === 'pdf' || jenisFile === 'ppt' || jenisFile === 'video') {
    return jenisFile;
  }
  return null;
}

export function buildSyllabusSlotExistsMessage(fileType: FileType): string {
  return (
    `Materi ${FILE_TYPE_LABEL[fileType]} untuk syllabus ini sudah ada. ` +
    'Silakan edit materi yang tersedia untuk menggantinya.'
  );
}

export function validateGoogleSlidesDownloadUrl(
  downloadUrl?: string | null,
): string {
  const trimmed = (downloadUrl || '').trim();
  if (!trimmed) {
    throw new Error('Please enter a Google Slides download URL.');
  }
  if (!GOOGLE_SLIDES_BASE_PATTERN.test(trimmed)) {
    throw new Error(
      'Download URL must be a valid Google Slides link (https://docs.google.com/presentation/...).',
    );
  }
  return trimmed;
}

export function resolvePublishedPptLink(linkInput?: string | null): string {
  const link = (linkInput || '').trim();
  if (
    link &&
    !(
      GOOGLE_SLIDES_BASE_PATTERN.test(link) &&
      (link.includes('/pub') || link.includes('/embed'))
    )
  ) {
    throw new Error(
      'Please use a published Google Slides URL (File → Share → Publish to web).',
    );
  }
  return link;
}

export function normalizeGoogleSlidesExportUrl(downloadUrl: string): string {
  const match = downloadUrl.match(GOOGLE_SLIDES_DOC_ID_PATTERN);
  if (match && !downloadUrl.includes('/export/pptx')) {
    return `https://docs.google.com/presentation/d/${match[1]}/export/pptx`;
  }
  return downloadUrl;
}

export function buildMaterialSafeDownloadFilename(
  material: Pick<Material, 'fileType' | 'title' | 'originalFileName'>,
): string {
  const isPpt = material.fileType === 'ppt';
  const ext = isPpt ? '.pptx' : '.pdf';
  const defaultBase = isPpt
    ? material.title || 'materi-presentasi'
    : material.title || 'materi-pdf';

  if (material.originalFileName && material.originalFileName.endsWith(ext)) {
    return material.originalFileName;
  }

  return `${material.originalFileName || defaultBase}${ext}`;
}

export function resolveMaterialRedirectPath(material: {
  session?: { id: string } | null;
  syllabus?: { id: string } | null;
}): string {
  if (material.syllabus?.id) {
    return `/syllabus/${material.syllabus.id}`;
  }
  return `/session/${material.session?.id || ''}`;
}

export function isHttpUrl(url?: string | null): boolean {
  if (!url) {
    return false;
  }
  return url.startsWith('http://') || url.startsWith('https://');
}

export function buildLocalDownloadCandidates(
  fileOrUrl: string,
  cwd: string = process.cwd(),
): string[] {
  const rel = fileOrUrl.startsWith('/') ? fileOrUrl.slice(1) : fileOrUrl;
  return [
    path.join(cwd, rel),
    path.join(cwd, 'uploads', rel),
    path.join(cwd, 'public', rel),
  ];
}

export function buildDeleteFileCandidates(
  url: string,
  cwd: string = process.cwd(),
): string[] {
  if (!url || /^https?:\/\//i.test(url)) {
    return [];
  }

  const rel = url.startsWith('/') ? url.slice(1) : url;

  if (rel.startsWith('asset/')) {
    return [path.join(cwd, 'public', rel)];
  }

  if (rel.startsWith('uploads/')) {
    return [path.join(cwd, rel), path.join(cwd, 'public', rel)];
  }

  return [path.join(cwd, 'public', rel), path.join(cwd, rel)];
}

export function resolveStaticViewerFilePath(
  file?: string,
  cwd: string = process.cwd(),
): string | null {
  if (!file || /^https?:\/\//i.test(file)) {
    return null;
  }

  const staticRoots: Record<string, string> = {
    '/asset/': path.join(cwd, 'public', 'asset'),
    '/uploads/': path.join(cwd, 'uploads'),
    '/public/': path.join(cwd, 'src', 'common', 'public'),
  };

  for (const [prefix, root] of Object.entries(staticRoots)) {
    if (file.startsWith(prefix)) {
      const rel = decodeURIComponent(file.slice(prefix.length).split('?')[0]);
      return path.join(root, rel);
    }
  }

  return null;
}
