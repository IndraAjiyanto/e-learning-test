/**
 * Body multipart setelah `ValidateImageInterceptor` menyimpan berkas
 * dokumentasi dan menuliskan URL publiknya ke `uploadedImageUrls`.
 */
export interface LogbookUploadBody {
  uploadedImageUrls?: string[];
}

/** Subset `req.user` yang dibutuhkan workflow logbook. */
export interface LogbookActor {
  id: string;
  role: string;
}

/**
 * Siapa yang menerima respons: admin/super_admin diarahkan ke halaman sesi,
 * peserta ke halaman `myProgram`. `null` untuk role lain (tidak ada redirect,
 * sama seperti perilaku controller sebelum refactor).
 */
export type LogbookAudience = 'admin' | 'user' | null;

/** Bentuk minimal sesi yang dibutuhkan untuk menyusun URL redirect. */
export interface LogbookRedirectSession {
  id: string;
  weeks: { course: { id: string } };
}

export interface UpdateDocumentationOptions {
  /** `true` bila request membawa berkas dokumentasi baru (size > 0). */
  hasNewDocumentation: boolean;
  uploadBody?: LogbookUploadBody | null;
  /** Fallback lama: `file.path` dari Multer (kosong pada memory storage). */
  uploadedFilePath?: string | null;
}

export type LogbookSubmitResult =
  | { status: 'disabled'; redirectUrl: string }
  | {
      status: 'created';
      audience: LogbookAudience;
      redirectUrl: string | null;
    }
  | {
      status: 'failed';
      audience: LogbookAudience;
      message: string;
      redirectUrl: string | null;
    };

export type LogbookUpdateResult =
  | { status: 'updated'; redirectUrl: string | null }
  | { status: 'failed'; message: string; redirectUrl: string | null };

export type LogbookProcessUpdateResult =
  | { status: 'locked'; redirectUrl: string }
  | { status: 'updated'; redirectUrl: string }
  | { status: 'failed'; message: string; redirectUrl: string };
