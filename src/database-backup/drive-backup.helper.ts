import { Logger } from '@nestjs/common';
import { google, drive_v3 } from 'googleapis';
import * as fs from 'node:fs';

export const DEFAULT_TIMEZONE = 'Asia/Jakarta';
export const DEFAULT_RETENTION_DAYS = 30;

export type BackupTrigger = 'cron' | 'manual' | 'cli';

export interface BackupResult {
  trigger: BackupTrigger;
  fileName: string;
  fileId: string;
  sizeBytes: number;
  webViewLink?: string | null;
  createdTime?: string | null;
  folderId: string;
  deletedOldBackupsCount: number;
  durationMs: number;
}

export interface DriveBackupItem {
  id: string;
  name: string;
  sizeBytes: number | null;
  sizeFormatted: string;
  createdTime: string | null;
  createdTimeFormatted: string;
  webViewLink: string | null;
}

export interface BackupLastRun {
  at: string;
  trigger: BackupTrigger;
  status: 'success' | 'failed';
  fileName?: string;
  fileId?: string;
  sizeBytes?: number;
  webViewLink?: string | null;
  deletedOldBackupsCount?: number;
  durationMs?: number;
  error?: string;
}

export interface BackupStatus {
  enabled: boolean;
  cron: string;
  timezone: string;
  retentionDays: number;
  isRunning: boolean;
  driveFolderConfigured: boolean;
  driveAuthConfigured: boolean;
  lastRun: BackupLastRun | null;
}

export interface DriveAuthOptions {
  folderId?: string;
  oauthRefreshToken?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  missingFolderMessage?: string;
}

export function hasDriveAuthConfig(options?: {
  oauthRefreshToken?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
}): boolean {
  const oauthClientId = (
    options?.oauthClientId ?? process.env.GOOGLE_OAUTH_CLIENT_ID
  )?.trim();
  const oauthClientSecret = (
    options?.oauthClientSecret ?? process.env.GOOGLE_OAUTH_CLIENT_SECRET
  )?.trim();
  const oauthRefreshToken = options?.oauthRefreshToken?.trim();

  const hasOAuth = Boolean(
    oauthClientId && oauthClientSecret && oauthRefreshToken,
  );
  const hasServiceAccount = Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() &&
    process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim(),
  );
  return hasOAuth || hasServiceAccount;
}

export function createDriveClient(options: DriveAuthOptions): {
  drive: drive_v3.Drive;
  folderId: string;
} {
  const oauthClientId = (
    options.oauthClientId ?? process.env.GOOGLE_OAUTH_CLIENT_ID
  )?.trim();
  const oauthClientSecret = (
    options.oauthClientSecret ?? process.env.GOOGLE_OAUTH_CLIENT_SECRET
  )?.trim();
  const oauthRefreshToken = options.oauthRefreshToken?.trim();
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(
    /\\n/g,
    '\n',
  ).trim();
  const folderId = options.folderId?.trim();
  const delegatedUser = process.env.GOOGLE_DRIVE_IMPERSONATED_USER?.trim();

  if (!folderId) {
    throw new Error(
      options.missingFolderMessage ||
        'Folder Google Drive belum dikonfigurasi.',
    );
  }

  const auth =
    oauthClientId && oauthClientSecret && oauthRefreshToken
      ? new google.auth.OAuth2(oauthClientId, oauthClientSecret)
      : clientEmail && privateKey
        ? new google.auth.JWT({
            email: clientEmail,
            key: privateKey,
            scopes: ['https://www.googleapis.com/auth/drive'],
            ...(delegatedUser ? { subject: delegatedUser } : {}),
          })
        : null;

  if (!auth) {
    throw new Error(
      'Kredensial Google Drive belum dikonfigurasi. Isi Google OAuth (CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN) atau Service Account.',
    );
  }

  if (auth instanceof google.auth.OAuth2) {
    auth.setCredentials({ refresh_token: oauthRefreshToken });
  }

  return { drive: google.drive({ version: 'v3', auth }), folderId };
}

export async function uploadGzipBackupToDrive(params: {
  drive: drive_v3.Drive;
  folderId: string;
  fileName: string;
  filePath: string;
  description: string;
  appProperties: Record<string, string>;
}): Promise<{
  id: string;
  name?: string | null;
  webViewLink?: string | null;
  createdTime?: string | null;
}> {
  const { drive, folderId, fileName, filePath, description, appProperties } =
    params;

  try {
    const response = await drive.files.create({
      requestBody: {
        name: fileName,
        parents: [folderId],
        description,
        appProperties,
      },
      media: {
        mimeType: 'application/gzip',
        body: fs.createReadStream(filePath),
      },
      fields: 'id, name, webViewLink, createdTime',
      supportsAllDrives: true,
    });

    const fileId = response.data.id;
    if (!fileId) {
      throw new Error('Google Drive tidak mengembalikan ID file backup.');
    }

    return {
      id: fileId,
      name: response.data.name,
      webViewLink: response.data.webViewLink,
      createdTime: response.data.createdTime,
    };
  } catch (error: unknown) {
    const errObj = error as {
      response?: { data?: { error?: { message?: string } } };
      message?: string;
    };
    const message =
      errObj?.response?.data?.error?.message || errObj?.message || '';
    if (
      typeof message === 'string' &&
      message.toLowerCase().includes('storage quota')
    ) {
      throw new Error(
        'Kuota penyimpanan Google Drive penuh atau service account tidak memiliki kuota. Gunakan Google OAuth user atau Shared Drive folder.',
      );
    }
    throw error;
  }
}

export async function cleanupOldDriveBackups(params: {
  drive: drive_v3.Drive;
  folderId: string;
  namePrefix: string;
  strictNameRegex: RegExp;
  currentFileId: string;
  retentionDays: number;
  logger: Logger;
}): Promise<number> {
  const {
    drive,
    folderId,
    namePrefix,
    strictNameRegex,
    currentFileId,
    retentionDays,
    logger,
  } = params;
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

  let deletedCount = 0;
  let pageToken: string | undefined;

  do {
    const listResponse = await drive.files.list({
      q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false and name contains '${namePrefix.replace(/'/g, "\\'")}'`,
      fields: 'nextPageToken, files(id, name, createdTime)',
      orderBy: 'createdTime desc',
      pageSize: 100,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });

    const files = listResponse.data.files ?? [];
    for (const file of files) {
      if (!file.id || file.id === currentFileId) continue;
      if (!file.name || !strictNameRegex.test(file.name)) continue;
      if (!file.createdTime) continue;

      const createdMs = Date.parse(file.createdTime);
      if (!Number.isFinite(createdMs) || createdMs >= cutoffMs) continue;

      try {
        await drive.files.delete({
          fileId: file.id,
          supportsAllDrives: true,
        });
        deletedCount++;
        logger.log(
          `Menghapus backup lama dari Google Drive: ${file.name} (${file.id})`,
        );
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(
          `Gagal menghapus backup lama ${file.name} (${file.id}): ${message}`,
        );
      }
    }

    pageToken = listResponse.data.nextPageToken ?? undefined;
  } while (pageToken);

  return deletedCount;
}

export async function listRecentDriveBackups(params: {
  drive: drive_v3.Drive;
  folderId: string;
  namePrefix: string;
  strictNameRegex: RegExp;
  limit: number;
  timezone: string;
}): Promise<DriveBackupItem[]> {
  const { drive, folderId, namePrefix, strictNameRegex, limit, timezone } =
    params;

  const listResponse = await drive.files.list({
    q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false and name contains '${namePrefix.replace(/'/g, "\\'")}'`,
    fields: 'files(id, name, size, createdTime, webViewLink)',
    orderBy: 'createdTime desc',
    pageSize: Math.min(Math.max(limit, 1), 100),
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  const files = (listResponse.data.files ?? []).filter(
    (file): file is drive_v3.Schema$File & { id: string; name: string } =>
      Boolean(file.id && file.name && strictNameRegex.test(file.name)),
  );

  return files.slice(0, limit).map((file) => {
    const parsedSize = file.size ? Number.parseInt(file.size, 10) : NaN;
    const sizeBytes = Number.isFinite(parsedSize) ? parsedSize : null;
    const createdTime = file.createdTime ?? null;
    return {
      id: file.id,
      name: file.name,
      sizeBytes,
      sizeFormatted: sizeBytes !== null ? formatBytes(sizeBytes) : '-',
      createdTime,
      createdTimeFormatted: formatDisplayDate(createdTime, timezone),
      webViewLink: file.webViewLink ?? null,
    };
  });
}

export function parseRetentionDays(
  rawValue: string | undefined,
  defaultDays = DEFAULT_RETENTION_DAYS,
): number {
  const raw = rawValue?.trim();
  if (!raw) return defaultDays;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return defaultDays;
  }
  return parsed;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  return `${value.toFixed(2)} ${units[unitIdx]}`;
}

export function formatDisplayDate(
  isoDate?: string | null,
  timezone = DEFAULT_TIMEZONE,
): string {
  if (!isoDate) return '-';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: timezone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function formatTimestamp(date: Date, timezone = DEFAULT_TIMEZONE): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const getPart = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value ?? '00';

    const hour = getPart('hour') === '24' ? '00' : getPart('hour');
    return `${getPart('year')}-${getPart('month')}-${getPart('day')}_${hour}-${getPart('minute')}-${getPart('second')}`;
  } catch {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  }
}
