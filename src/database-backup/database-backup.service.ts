import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Cron, SchedulerRegistry } from '@nestjs/schedule';
import { google, drive_v3 } from 'googleapis';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import * as zlib from 'node:zlib';
import { DataSource } from 'typeorm';

export const DATABASE_BACKUP_JOB_NAME = 'database-backup';
const DEFAULT_CRON_EXPRESSION = '0 3 * * *';
const DEFAULT_TIMEZONE = 'Asia/Jakarta';
const DEFAULT_RETENTION_DAYS = 30;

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

export interface BackupStatus {
  enabled: boolean;
  cron: string;
  timezone: string;
  retentionDays: number;
  isRunning: boolean;
  driveFolderConfigured: boolean;
  driveAuthConfigured: boolean;
  lastRun: {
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
  } | null;
}

@Injectable()
export class DatabaseBackupService
  implements OnModuleInit, OnApplicationBootstrap
{
  private readonly logger = new Logger(DatabaseBackupService.name);
  private isRunning = false;
  private scheduledBackupEnabled: boolean | null = null;
  private lastRun: BackupStatus['lastRun'] = null;

  constructor(
    @Optional() private readonly schedulerRegistry?: SchedulerRegistry,
    @Optional()
    @Inject(getDataSourceToken())
    private readonly dataSource?: DataSource,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.dataSource) {
      this.scheduledBackupEnabled = this.isBackupEnabledFromEnvironment();
      return;
    }

    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS "database_backup_settings" (
        "id" integer PRIMARY KEY CHECK ("id" = 1),
        "enabled" boolean NOT NULL
      )
    `);

    const initialEnabled = this.isBackupEnabledFromEnvironment();
    await this.dataSource.query(
      `INSERT INTO "database_backup_settings" ("id", "enabled")
       VALUES (1, $1)
       ON CONFLICT ("id") DO NOTHING`,
      [initialEnabled],
    );
    const rows: Array<{ enabled: boolean }> = await this.dataSource.query(
      `SELECT "enabled" FROM "database_backup_settings" WHERE "id" = 1`,
    );
    if (!rows.length) {
      throw new Error('Status cron backup tidak ditemukan di database.');
    }

    this.scheduledBackupEnabled = rows[0].enabled;
  }

  onApplicationBootstrap(): void {
    const enabled = this.isBackupEnabled();
    const cron = this.getCronExpression();
    const timezone = this.getTimezone();
    const retentionDays = this.getRetentionDays();

    this.applyScheduledBackupState(enabled);
    if (enabled) {
      this.logger.log(
        `Database backup cronjob aktif: jadwal="${cron}", timezone="${timezone}", retensi=${retentionDays} hari.`,
      );
    } else {
      this.logger.log('Database backup cronjob dinonaktifkan.');
    }
  }

  @Cron(process.env.DB_BACKUP_CRON || DEFAULT_CRON_EXPRESSION, {
    name: DATABASE_BACKUP_JOB_NAME,
    timeZone: process.env.DB_BACKUP_TIMEZONE || DEFAULT_TIMEZONE,
  })
  async handleScheduledBackup(): Promise<void> {
    if (!this.isBackupEnabled()) {
      return;
    }

    if (this.isRunning) {
      this.logger.warn(
        'Melewati jadwal backup database karena proses backup sebelumnya masih berjalan.',
      );
      return;
    }

    try {
      const result = await this.runBackup('cron');
      this.logger.log(
        `Backup database terjadwal selesai: ${result.fileName} (${result.sizeBytes} bytes, Drive ID: ${result.fileId})`,
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Backup database terjadwal gagal: ${message}`);
    }
  }

  getStatus(): BackupStatus {
    return {
      enabled: this.isBackupEnabled(),
      cron: this.getCronExpression(),
      timezone: this.getTimezone(),
      retentionDays: this.getRetentionDays(),
      isRunning: this.isRunning,
      driveFolderConfigured: Boolean(this.getBackupFolderId()),
      driveAuthConfigured: this.hasDriveAuthConfig(),
      lastRun: this.lastRun,
    };
  }

  async setScheduledBackupEnabled(enabled: boolean): Promise<void> {
    if (!this.dataSource) {
      throw new Error('Penyimpanan status cron backup belum tersedia.');
    }

    const job = this.getScheduledBackupJob();
    await this.dataSource.query(
      `INSERT INTO "database_backup_settings" ("id", "enabled")
       VALUES (1, $1)
       ON CONFLICT ("id") DO UPDATE SET "enabled" = EXCLUDED."enabled"`,
      [enabled],
    );

    this.scheduledBackupEnabled = enabled;
    if (enabled) {
      job.start();
    } else {
      void job.stop();
    }

    this.logger.log(
      `Cron backup database ${enabled ? 'diaktifkan' : 'dinonaktifkan'} oleh Super Admin.`,
    );
  }

  async runBackup(trigger: BackupTrigger = 'manual'): Promise<BackupResult> {
    if (this.isRunning) {
      throw new ConflictException('Proses backup database sedang berjalan.');
    }

    this.isRunning = true;
    const startedAt = Date.now();
    let tempFilePath: string | null = null;

    try {
      const dbConfig = this.getDatabaseConfig();
      const { drive, folderId } = this.getDriveClient();
      const sanitizedDbName = this.sanitizeFileSegment(dbConfig.database);
      const timestamp = this.formatTimestamp(new Date());
      const fileName = `db-backup-${sanitizedDbName}-${timestamp}.sql.gz`;
      const tempDir = process.env.DB_BACKUP_TEMP_DIR?.trim() || os.tmpdir();
      await fsPromises.mkdir(tempDir, { recursive: true });
      tempFilePath = path.join(tempDir, `${fileName}.${process.pid}.tmp`);

      this.logger.log(
        `Memulai backup database "${dbConfig.database}" (trigger: ${trigger})...`,
      );

      await this.dumpDatabaseToGzipFile(dbConfig, tempFilePath);

      const stat = await fsPromises.stat(tempFilePath);
      if (stat.size <= 0) {
        throw new Error('File hasil dump database kosong (0 bytes).');
      }

      const uploaded = await this.uploadBackupToDrive(
        drive,
        folderId,
        fileName,
        tempFilePath,
        dbConfig.database,
      );

      const retentionDays = this.getRetentionDays();
      const deletedOldBackupsCount =
        retentionDays > 0
          ? await this.cleanupOldBackups(
              drive,
              folderId,
              sanitizedDbName,
              uploaded.id,
              retentionDays,
            )
          : 0;

      const durationMs = Date.now() - startedAt;
      const result: BackupResult = {
        trigger,
        fileName: uploaded.name || fileName,
        fileId: uploaded.id,
        sizeBytes: stat.size,
        webViewLink: uploaded.webViewLink ?? null,
        createdTime: uploaded.createdTime ?? null,
        folderId,
        deletedOldBackupsCount,
        durationMs,
      };

      this.lastRun = {
        at: new Date().toISOString(),
        trigger,
        status: 'success',
        fileName: result.fileName,
        fileId: result.fileId,
        sizeBytes: result.sizeBytes,
        webViewLink: result.webViewLink,
        deletedOldBackupsCount: result.deletedOldBackupsCount,
        durationMs: result.durationMs,
      };

      return result;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.lastRun = {
        at: new Date().toISOString(),
        trigger,
        status: 'failed',
        durationMs: Date.now() - startedAt,
        error: message,
      };
      throw error;
    } finally {
      this.isRunning = false;
      if (tempFilePath) {
        await fsPromises.unlink(tempFilePath).catch(() => undefined);
      }
    }
  }

  private isBackupEnabled(): boolean {
    return this.scheduledBackupEnabled ?? this.isBackupEnabledFromEnvironment();
  }

  private isBackupEnabledFromEnvironment(): boolean {
    return process.env.DB_BACKUP_ENABLED?.trim().toLowerCase() !== 'false';
  }

  private getScheduledBackupJob() {
    if (!this.schedulerRegistry) {
      throw new Error('Scheduler backup database belum tersedia.');
    }

    return this.schedulerRegistry.getCronJob(DATABASE_BACKUP_JOB_NAME);
  }

  private applyScheduledBackupState(enabled: boolean): void {
    const job = this.getScheduledBackupJob();
    if (enabled) {
      job.start();
    } else {
      void job.stop();
    }
  }

  private getCronExpression(): string {
    return process.env.DB_BACKUP_CRON?.trim() || DEFAULT_CRON_EXPRESSION;
  }

  private getTimezone(): string {
    return process.env.DB_BACKUP_TIMEZONE?.trim() || DEFAULT_TIMEZONE;
  }

  private getRetentionDays(): number {
    const raw = process.env.DB_BACKUP_RETENTION_DAYS?.trim();
    if (!raw) return DEFAULT_RETENTION_DAYS;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return DEFAULT_RETENTION_DAYS;
    }
    return parsed;
  }

  private getBackupFolderId(): string | undefined {
    return (
      process.env.GOOGLE_DRIVE_BACKUP_FOLDER_ID?.trim() ||
      process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() ||
      undefined
    );
  }

  private getBackupOAuthRefreshToken(): string | undefined {
    return (
      process.env.DB_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ||
      process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ||
      undefined
    );
  }

  private hasDriveAuthConfig(): boolean {
    const hasOAuth = Boolean(
      process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() &&
      this.getBackupOAuthRefreshToken(),
    );
    const hasServiceAccount = Boolean(
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() &&
      process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim(),
    );
    return hasOAuth || hasServiceAccount;
  }

  private getDatabaseConfig(): {
    host: string;
    port: string;
    username: string;
    password: string;
    database: string;
  } {
    const host = process.env.DB_HOST?.trim() || 'localhost';
    const port = process.env.DB_PORT?.trim() || '5432';
    const username = process.env.DB_USERNAME?.trim();
    const password = process.env.DB_PASSWORD ?? '';
    const database = process.env.DB_NAME?.trim();

    if (!username || !database) {
      throw new Error(
        'Konfigurasi database belum lengkap. Pastikan DB_USERNAME dan DB_NAME sudah diisi di environment.',
      );
    }

    return { host, port, username, password, database };
  }

  private getDriveClient(): { drive: drive_v3.Drive; folderId: string } {
    const oauthClientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
    const oauthClientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
    const oauthRefreshToken = this.getBackupOAuthRefreshToken();
    const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
    const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(
      /\\n/g,
      '\n',
    ).trim();
    const folderId = this.getBackupFolderId();
    const delegatedUser = process.env.GOOGLE_DRIVE_IMPERSONATED_USER?.trim();

    if (!folderId) {
      throw new Error(
        'Folder Google Drive belum dikonfigurasi. Isi GOOGLE_DRIVE_BACKUP_FOLDER_ID atau GOOGLE_DRIVE_FOLDER_ID.',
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

  private async dumpDatabaseToGzipFile(
    dbConfig: {
      host: string;
      port: string;
      username: string;
      password: string;
      database: string;
    },
    outputFilePath: string,
  ): Promise<void> {
    const pgDumpBin = process.env.PG_DUMP_PATH?.trim() || 'pg_dump';
    const args = [
      '-h',
      dbConfig.host,
      '-p',
      dbConfig.port,
      '-U',
      dbConfig.username,
      '-d',
      dbConfig.database,
      '--clean',
      '--if-exists',
      '--no-owner',
      '--no-acl',
    ];

    const pgDump = spawn(pgDumpBin, args, {
      env: {
        ...process.env,
        PGPASSWORD: dbConfig.password,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderrOutput = '';
    pgDump.stderr.on('data', (chunk: Buffer) => {
      stderrOutput += chunk.toString();
    });

    const exitPromise = new Promise<void>((resolve, reject) => {
      pgDump.once('error', (err) => {
        reject(
          new Error(
            `Gagal menjalankan "${pgDumpBin}": ${err.message}. Pastikan PostgreSQL client (pg_dump) terinstal atau atur PG_DUMP_PATH.`,
          ),
        );
      });
      pgDump.once('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          const detail = stderrOutput.trim();
          reject(
            new Error(
              `pg_dump berhenti dengan kode ${code ?? 'unknown'}${detail ? `: ${detail}` : ''}`,
            ),
          );
        }
      });
    });

    const gzip = zlib.createGzip({ level: 6 });
    const writeStream = fs.createWriteStream(outputFilePath);

    try {
      await Promise.all([
        pipeline(pgDump.stdout, gzip, writeStream).catch((err) => {
          pgDump.kill();
          throw err;
        }),
        exitPromise,
      ]);
    } finally {
      if (!pgDump.killed && pgDump.exitCode === null) {
        pgDump.kill();
      }
    }
  }

  private async uploadBackupToDrive(
    drive: drive_v3.Drive,
    folderId: string,
    fileName: string,
    filePath: string,
    dbName: string,
  ): Promise<{
    id: string;
    name?: string | null;
    webViewLink?: string | null;
    createdTime?: string | null;
  }> {
    try {
      const response = await drive.files.create({
        requestBody: {
          name: fileName,
          parents: [folderId],
          description: `PostgreSQL backup for database ${dbName}`,
          appProperties: {
            backupType: 'postgres',
            dbName,
          },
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

  private async cleanupOldBackups(
    drive: drive_v3.Drive,
    folderId: string,
    sanitizedDbName: string,
    currentFileId: string,
    retentionDays: number,
  ): Promise<number> {
    const prefix = `db-backup-${sanitizedDbName}-`;
    const strictNameRegex = this.getBackupNameRegex(sanitizedDbName);
    const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

    let deletedCount = 0;
    let pageToken: string | undefined;

    do {
      const listResponse = await drive.files.list({
        q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false and name contains '${prefix.replace(/'/g, "\\'")}'`,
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
          this.logger.log(
            `Menghapus backup lama dari Google Drive: ${file.name} (${file.id})`,
          );
        } catch (error: unknown) {
          const message =
            error instanceof Error ? error.message : String(error);
          this.logger.warn(
            `Gagal menghapus backup lama ${file.name} (${file.id}): ${message}`,
          );
        }
      }

      pageToken = listResponse.data.nextPageToken ?? undefined;
    } while (pageToken);

    return deletedCount;
  }

  async listRecentBackups(limit = 20): Promise<{
    items: DriveBackupItem[];
    error: string | null;
  }> {
    try {
      const dbName = process.env.DB_NAME?.trim();
      if (!dbName) {
        return {
          items: [],
          error: 'DB_NAME belum dikonfigurasi di environment.',
        };
      }

      const { drive, folderId } = this.getDriveClient();
      const sanitizedDbName = this.sanitizeFileSegment(dbName);
      const prefix = `db-backup-${sanitizedDbName}-`;
      const strictNameRegex = this.getBackupNameRegex(sanitizedDbName);

      const listResponse = await drive.files.list({
        q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false and name contains '${prefix.replace(/'/g, "\\'")}'`,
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

      const items: DriveBackupItem[] = files.slice(0, limit).map((file) => {
        const parsedSize = file.size ? Number.parseInt(file.size, 10) : NaN;
        const sizeBytes = Number.isFinite(parsedSize) ? parsedSize : null;
        const createdTime = file.createdTime ?? null;
        return {
          id: file.id,
          name: file.name,
          sizeBytes,
          sizeFormatted: sizeBytes !== null ? this.formatBytes(sizeBytes) : '-',
          createdTime,
          createdTimeFormatted: this.formatDisplayDate(createdTime),
          webViewLink: file.webViewLink ?? null,
        };
      });

      return { items, error: null };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { items: [], error: message };
    }
  }

  formatBytes(bytes: number): string {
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

  formatDisplayDate(isoDate?: string | null): string {
    if (!isoDate) return '-';
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return '-';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        timeZone: this.getTimezone(),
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

  private getBackupNameRegex(sanitizedDbName: string): RegExp {
    const escapedDbName = sanitizedDbName.replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&',
    );
    return new RegExp(
      `^db-backup-${escapedDbName}-\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}\\.sql\\.gz$`,
    );
  }

  private sanitizeFileSegment(value: string): string {
    return value.replace(/[^a-zA-Z0-9_-]/g, '_');
  }

  private formatTimestamp(date: Date): string {
    const tz = this.getTimezone();
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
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
}
