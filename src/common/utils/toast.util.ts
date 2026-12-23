import type { Request, Response } from 'express';

export interface ToastPayload {
  title: string;
  description: string;
}

const TOAST_FLASH_KEY = 'toast';
const TOAST_ERROR_FLASH_KEY = 'toastError';

/**
 * Kirim toast sukses untuk komponen ui/super_admin/toast/success.
 *
 * Judul & deskripsi dibawa bersama dalam satu payload supaya copy notifikasi
 * hidup di controller saja, tidak terbelah antara controller & .hbs.
 *
 * Sengaja memakai key `toast`, bukan `success`: partial global `sweetalert`
 * merender flash `success` sebagai toast SweetAlert sendiri, jadi memakai
 * `success` akan memunculkan dua notifikasi untuk satu aksi.
 */
export function flashToast(
  req: Request,
  title: string,
  description: string,
): void {
  req.flash(TOAST_FLASH_KEY, JSON.stringify({ title, description }));
}

/** Baca flash toast (sekali pakai); null bila kosong atau isinya bukan JSON valid. */
export function readFlashToast(req: Request): ToastPayload | null {
  const [raw] = req.flash(TOAST_FLASH_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<ToastPayload>;
    if (!parsed?.title) return null;

    return { title: parsed.title, description: parsed.description ?? '' };
  } catch {
    return null;
  }
}

/**
 * Kirim toast gagal untuk komponen ui/super_admin/toast/error.
 *
 * Kembaran flashToast di atas. Key-nya `toastError`, bukan `error`: partial
 * global `sweetalert` masih merender flash `error` sebagai toast SweetAlert
 * sendiri, jadi memakai key yang sama akan memunculkan dua notifikasi untuk
 * satu kegagalan.
 */
export function flashToastError(
  req: Request,
  title: string,
  description: string,
): void {
  req.flash(TOAST_ERROR_FLASH_KEY, JSON.stringify({ title, description }));
}

/** Baca flash toast gagal (sekali pakai); null bila kosong atau bukan JSON valid. */
export function readFlashToastError(req: Request): ToastPayload | null {
  const [raw] = req.flash(TOAST_ERROR_FLASH_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<ToastPayload>;
    if (!parsed?.title) return null;

    return { title: parsed.title, description: parsed.description ?? '' };
  } catch {
    return null;
  }
}

const TOAST_WARNING_FLASH_KEY = 'toastWarning';

/**
 * Kirim toast warning untuk komponen ui/super_admin/toast/warning.
 */
export function flashToastWarning(
  req: Request,
  title: string,
  description: string,
): void {
  req.flash(TOAST_WARNING_FLASH_KEY, JSON.stringify({ title, description }));
}

/** Baca flash toast warning (sekali pakai); null bila kosong atau bukan JSON valid. */
export function readFlashToastWarning(req: Request): ToastPayload | null {
  const [raw] = req.flash(TOAST_WARNING_FLASH_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<ToastPayload>;
    if (!parsed?.title) return null;

    return { title: parsed.title, description: parsed.description ?? '' };
  } catch {
    return null;
  }
}

const TOAST_INFO_FLASH_KEY = 'toastInfo';

/**
 * Kirim toast info untuk komponen ui/super_admin/toast/info.
 */
export function flashToastInfo(
  req: Request,
  title: string,
  description: string,
): void {
  req.flash(TOAST_INFO_FLASH_KEY, JSON.stringify({ title, description }));
}

/** Baca flash toast info (sekali pakai); null bila kosong atau bukan JSON valid. */
export function readFlashToastInfo(req: Request): ToastPayload | null {
  const [raw] = req.flash(TOAST_INFO_FLASH_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<ToastPayload>;
    if (!parsed?.title) return null;

    return { title: parsed.title, description: parsed.description ?? '' };
  } catch {
    return null;
  }
}

/**
 * Kembalikan flash yang sudah dikonsumsi middleware global (`src/main.ts`)
 * ke dalam session sebelum redirect lanjutan dari handler GET.
 * Tanpa ini, double-redirect (mis. GET /quiz/:id -> /syllabus/quiz/detail/:id)
 * akan menghilangkan notifikasi karena `req.flash()` bersifat sekali baca.
 */
export function preserveFlashMessages(req: Request, res: Response): void {
  const locals = res.locals as
    | {
        toast?: ToastPayload | null;
        toastError?: ToastPayload | null;
        toastWarning?: ToastPayload | null;
        toastInfo?: ToastPayload | null;
        success?: string[];
        error?: string[];
        info?: string[];
        warning?: string[];
      }
    | undefined;

  if (!locals || typeof req.flash !== 'function') return;

  if (locals.toast?.title) {
    flashToast(req, locals.toast.title, locals.toast.description ?? '');
  }
  if (locals.toastError?.title) {
    flashToastError(
      req,
      locals.toastError.title,
      locals.toastError.description ?? '',
    );
  }
  if (locals.toastWarning?.title) {
    flashToastWarning(
      req,
      locals.toastWarning.title,
      locals.toastWarning.description ?? '',
    );
  }
  if (locals.toastInfo?.title) {
    flashToastInfo(
      req,
      locals.toastInfo.title,
      locals.toastInfo.description ?? '',
    );
  }

  for (const key of ['success', 'error', 'info', 'warning'] as const) {
    const messages = locals[key];
    if (Array.isArray(messages) && messages.length > 0) {
      messages.forEach((msg) => req.flash(key, msg));
    }
  }
}
