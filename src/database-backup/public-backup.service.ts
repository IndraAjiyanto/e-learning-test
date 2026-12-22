import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { Cron, SchedulerRegistry } from '@nestjs/schedule';
import { getDataSourceToken } from '@nestjs/typeorm';
import * as fsPromises from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { DataSource } from 'typeorm';
import {
  BackupResult,
  BackupStatus,
  BackupTrigger,
  cleanupOldDriveBackups,
  createDriveClient,
  DEFAULT_TIMEZONE,
  DriveBackupItem,
  formatBytes,
  formatDisplayDate,
  formatTimestamp,
  hasDriveAuthConfig,
  listRecentDriveBackups,
  parseRetentionDays,
  uploadGzipBackupToDrive,
} from './drive-backup.helper';
import { createTarGzipArchive } from './tar-gzip.helper';

export const PUBLIC_BACKUP_JOB_NAME = 'public-backup';
const DEFAULT_PUBLIC_CRON_EXPRESSION = '0 4 * * *';
const DEFAULT_PUBLIC_RETENTION_DAYS = 7;
const DEFAULT_PUBLIC_GZIP_LEVEL = 1;
const PUBLIC_BACKUP_NAME_PREFIX = 'public-backup-';
const PUBLIC_BACKUP_NAME_REGEX =
  /^public-backup-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.tar\.gz$/;

export interface PublicBackupResult extends BackupResult {
  fileCount: number;
}

@Injectable()
export class PublicBackupService
  implements OnModuleInit, OnApplicationBootstrap
{
  private readonly logger = new Logger(PublicBackupService.name);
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
      CREATE TABLE IF NOT EXISTS "public_backup_settings" (
        "id" integer PRIMARY KEY CHECK ("id" = 1),
        "enabled" boolean NOT NULL
      )
    `);

    const initialEnabled = this.isBackupEnabledFromEnvironment();
    await this.dataSource.query(
      `INSERT INTO "public_backup_settings" ("id", "enabled")
       VALUES (1, $1)
       ON CONFLICT ("id") DO NOTHING`,
      [initialEnabled],
    );
    const rows: Array<{ enabled: boolean }> = await this.dataSource.query(
      `SELECT "enabled" FROM "public_backup_settings" WHERE "id" = 1`,
    );
    if (!rows.length) {
      throw new Error(
        'Status cron backup folder public tidak ditemukan di database.',
      );
    }

    this.scheduledBackupEnabled = rows[0].enabled;
  }

  onApplicationBootstrap(): void {
    const enabled = this.isBackupEnabled();
    const cron = this.getCronExpression();
    const timezone = this.getTimezone();
    const retentionDays = this.getRetentionDays();

    if (!this.tryApplyScheduledBackupState(enabled)) {
      this.logger.log(
        'Public folder backup cronjob tidak dijadwalkan di instance ini (ENABLE_CRON=false).',
      );
      return;
    }

    if (enabled) {
      this.logger.log(
        `Public folder backup cronjob aktif: jadwal="${cron}", timezone="${timezone}", retensi=${retentionDays} hari.`,
      );
    } else {
      this.logger.log('Public folder backup cronjob dinonaktifkan.');
    }
  }

  @Cron(process.env.PUBLIC_BACKUP_CRON || DEFAULT_PUBLIC_CRON_EXPRESSION, {
    name: PUBLIC_BACKUP_JOB_NAME,
    timeZone:
      process.env.PUBLIC_BACKUP_TIMEZONE ||
      process.env.DB_BACKUP_TIMEZONE ||
      DEFAULT_TIMEZONE,
  })
  async handleScheduledBackup(): Promise<void> {
    await this.syncScheduledBackupEnabledFromDb();
    if (!this.isBackupEnabled()) {
      return;
    }

    if (this.isRunning) {
      this.logger.warn(
        'Melewati jadwal backup folder public karena proses backup sebelumnya masih berjalan.',
      );
      return;
    }

    try {
      const result = await this.runBackup('cron');
      this.logger.log(
        `Backup folder public terjadwal selesai: ${result.fileName} (${result.fileCount} files, ${result.sizeBytes} bytes, Drive ID: ${result.fileId})`,
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Backup folder public terjadwal gagal: ${message}`);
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

  async syncScheduledBackupEnabledFromDb(): Promise<void> {
    if (!this.dataSource) {
      return;
    }
    try {
      const rows: Array<{ enabled: boolean }> = await this.dataSource.query(
        `SELECT "enabled" FROM "public_backup_settings" WHERE "id" = 1`,
      );
      if (!rows.length) {
        return;
      }
      const dbEnabled = rows[0].enabled;
      if (this.scheduledBackupEnabled !== dbEnabled) {
        this.scheduledBackupEnabled = dbEnabled;
        this.tryApplyScheduledBackupState(dbEnabled);
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Gagal menyinkronkan status cron backup folder public dari database: ${message}`,
      );
    }
  }

  async setScheduledBackupEnabled(enabled: boolean): Promise<void> {
    if (!this.dataSource) {
      throw new Error(
        'Public folder backup cron status storage is not available.',
      );
    }

    await this.dataSource.query(
      `INSERT INTO "public_backup_settings" ("id", "enabled")
       VALUES (1, $1)
       ON CONFLICT ("id") DO UPDATE SET "enabled" = EXCLUDED."enabled"`,
      [enabled],
    );

    this.scheduledBackupEnabled = enabled;
    this.tryApplyScheduledBackupState(enabled);

    this.logger.log(
      `Cron backup folder public ${enabled ? 'diaktifkan' : 'dinonaktifkan'} oleh Super Admin.`,
    );
  }

  async runBackup(
    trigger: BackupTrigger = 'manual',
  ): Promise<PublicBackupResult> {
    if (this.isRunning) {
      throw new ConflictException(
        'Public folder backup process is already running.',
      );
    }

    this.isRunning = true;
    const startedAt = Date.now();
    let tempFilePath: string | null = null;

    try {
      const sourceDir = this.getSourceDir();
      const { drive, folderId } = this.getDriveClient();
      const dbFolderId =
        process.env.GOOGLE_DRIVE_BACKUP_FOLDER_ID?.trim() ||
        process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();
      if (dbFolderId && folderId === dbFolderId) {
        this.logger.warn(
          'GOOGLE_DRIVE_PUBLIC_BACKUP_FOLDER_ID sama dengan folder backup database. Sebaiknya pisahkan folder Google Drive.',
        );
      }
      const timestamp = formatTimestamp(new Date(), this.getTimezone());
      const fileName = `${PUBLIC_BACKUP_NAME_PREFIX}${timestamp}.tar.gz`;
      const tempDir =
        process.env.PUBLIC_BACKUP_TEMP_DIR?.trim() ||
        process.env.DB_BACKUP_TEMP_DIR?.trim() ||
        os.tmpdir();
      await fsPromises.mkdir(tempDir, { recursive: true });
      tempFilePath = path.join(tempDir, `${fileName}.${process.pid}.tmp`);

      this.logger.log(
        `Memulai backup folder public "${sourceDir}" (trigger: ${trigger})...`,
      );

      const archiveResult = await createTarGzipArchive(
        sourceDir,
        'public',
        tempFilePath,
        { compressionLevel: this.getCompressionLevel() },
      );
      const { fileCount } = archiveResult;
      if (archiveResult.executedInWorker) {
        this.logger.log(
          `Arsip folder public selesai dibuat di Worker Thread #${archiveResult.workerThreadId} (${fileCount} files).`,
        );
      }

      const stat = await fsPromises.stat(tempFilePath);
      if (stat.size <= 0) {
        throw new Error('Public folder archive file is empty (0 bytes).');
      }

      const uploaded = await uploadGzipBackupToDrive({
        drive,
        folderId,
        fileName,
        filePath: tempFilePath,
        description: `Public folder archive backup (${fileCount} files)`,
        appProperties: {
          backupType: 'public-files',
          fileCount: String(fileCount),
        },
      });

      const retentionDays = this.getRetentionDays();
      const deletedOldBackupsCount =
        retentionDays > 0
          ? await cleanupOldDriveBackups({
              drive,
              folderId,
              namePrefix: PUBLIC_BACKUP_NAME_PREFIX,
              strictNameRegex: PUBLIC_BACKUP_NAME_REGEX,
              currentFileId: uploaded.id,
              retentionDays,
              logger: this.logger,
            })
          : 0;

      const durationMs = Date.now() - startedAt;
      const result: PublicBackupResult = {
        trigger,
        fileName: uploaded.name || fileName,
        fileId: uploaded.id,
        sizeBytes: stat.size,
        webViewLink: uploaded.webViewLink ?? null,
        createdTime: uploaded.createdTime ?? null,
        folderId,
        deletedOldBackupsCount,
        durationMs,
        fileCount,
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

  async listRecentBackups(limit = 20): Promise<{
    items: DriveBackupItem[];
    error: string | null;
  }> {
    try {
      const { drive, folderId } = this.getDriveClient();
      const items = await listRecentDriveBackups({
        drive,
        folderId,
        namePrefix: PUBLIC_BACKUP_NAME_PREFIX,
        strictNameRegex: PUBLIC_BACKUP_NAME_REGEX,
        limit,
        timezone: this.getTimezone(),
      });
      return { items, error: null };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { items: [], error: message };
    }
  }

  formatBytes(bytes: number): string {
    return formatBytes(bytes);
  }

  formatDisplayDate(isoDate?: string | null): string {
    return formatDisplayDate(isoDate, this.getTimezone());
  }

  private isBackupEnabled(): boolean {
    return this.scheduledBackupEnabled ?? this.isBackupEnabledFromEnvironment();
  }

  private isBackupEnabledFromEnvironment(): boolean {
    return process.env.PUBLIC_BACKUP_ENABLED?.trim().toLowerCase() !== 'false';
  }

  private tryApplyScheduledBackupState(enabled: boolean): boolean {
    if (!this.schedulerRegistry) {
      return false;
    }
    try {
      const job = this.schedulerRegistry.getCronJob(PUBLIC_BACKUP_JOB_NAME);
      if (enabled) {
        job.start();
      } else {
        void job.stop();
      }
      return true;
    } catch {
      return false;
    }
  }

  private getSourceDir(): string {
    const customDir = process.env.PUBLIC_BACKUP_SOURCE_DIR?.trim();
    if (!customDir) {
      return path.join(process.cwd(), 'public');
    }
    return path.isAbsolute(customDir)
      ? customDir
      : path.join(process.cwd(), customDir);
  }

  private getCronExpression(): string {
    return (
      process.env.PUBLIC_BACKUP_CRON?.trim() || DEFAULT_PUBLIC_CRON_EXPRESSION
    );
  }

  private getTimezone(): string {
    return (
      process.env.PUBLIC_BACKUP_TIMEZONE?.trim() ||
      process.env.DB_BACKUP_TIMEZONE?.trim() ||
      DEFAULT_TIMEZONE
    );
  }

  private getRetentionDays(): number {
    return parseRetentionDays(
      process.env.PUBLIC_BACKUP_RETENTION_DAYS,
      DEFAULT_PUBLIC_RETENTION_DAYS,
    );
  }

  private getCompressionLevel(): number {
    const raw = process.env.PUBLIC_BACKUP_GZIP_LEVEL?.trim();
    if (!raw || !/^[0-9]$/.test(raw)) {
      return DEFAULT_PUBLIC_GZIP_LEVEL;
    }
    return Number(raw);
  }

  private getBackupFolderId(): string | undefined {
    return (
      process.env.GOOGLE_DRIVE_PUBLIC_BACKUP_FOLDER_ID?.trim() || undefined
    );
  }

  private getBackupOAuthRefreshToken(): string | undefined {
    return (
      process.env.PUBLIC_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ||
      process.env.DB_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ||
      process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ||
      undefined
    );
  }

  private isUsingDbRefreshTokenFallback(): boolean {
    return (
      !process.env.PUBLIC_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN?.trim() &&
      Boolean(process.env.DB_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN?.trim())
    );
  }

  private getOAuthClientId(): string | undefined {
    return (
      process.env.PUBLIC_BACKUP_GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      (this.isUsingDbRefreshTokenFallback()
        ? process.env.DB_BACKUP_GOOGLE_OAUTH_CLIENT_ID?.trim()
        : undefined) ||
      process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      undefined
    );
  }

  private getOAuthClientSecret(): string | undefined {
    return (
      process.env.PUBLIC_BACKUP_GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
      (this.isUsingDbRefreshTokenFallback()
        ? process.env.DB_BACKUP_GOOGLE_OAUTH_CLIENT_SECRET?.trim()
        : undefined) ||
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
      undefined
    );
  }

  private hasDriveAuthConfig(): boolean {
    return hasDriveAuthConfig({
      oauthRefreshToken: this.getBackupOAuthRefreshToken(),
      oauthClientId: this.getOAuthClientId(),
      oauthClientSecret: this.getOAuthClientSecret(),
    });
  }

  private getDriveClient() {
    return createDriveClient({
      folderId: this.getBackupFolderId(),
      oauthRefreshToken: this.getBackupOAuthRefreshToken(),
      oauthClientId: this.getOAuthClientId(),
      oauthClientSecret: this.getOAuthClientSecret(),
      missingFolderMessage:
        'Google Drive folder for public folder backup is not configured. Set GOOGLE_DRIVE_PUBLIC_BACKUP_FOLDER_ID.',
    });
  }
}
