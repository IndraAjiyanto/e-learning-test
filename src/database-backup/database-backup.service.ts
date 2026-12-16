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
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import * as zlib from 'node:zlib';
import { DataSource } from 'typeorm';
import {
  BackupResult,
  BackupStatus,
  BackupTrigger,
  cleanupOldDriveBackups,
  createDriveClient,
  DEFAULT_RETENTION_DAYS,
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

export const DATABASE_BACKUP_JOB_NAME = 'database-backup';
const DEFAULT_CRON_EXPRESSION = '0 3 * * *';

export type { BackupTrigger, BackupResult, DriveBackupItem, BackupStatus };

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

    if (!this.tryApplyScheduledBackupState(enabled)) {
      this.logger.log(
        'Database backup cronjob tidak dijadwalkan di instance ini (ENABLE_CRON=false).',
      );
      return;
    }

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
    await this.syncScheduledBackupEnabledFromDb();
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

  async syncScheduledBackupEnabledFromDb(): Promise<void> {
    if (!this.dataSource) {
      return;
    }
    try {
      const rows: Array<{ enabled: boolean }> = await this.dataSource.query(
        `SELECT "enabled" FROM "database_backup_settings" WHERE "id" = 1`,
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
        `Gagal menyinkronkan status cron backup DB dari database: ${message}`,
      );
    }
  }

  async setScheduledBackupEnabled(enabled: boolean): Promise<void> {
    if (!this.dataSource) {
      throw new Error('Penyimpanan status cron backup belum tersedia.');
    }

    await this.dataSource.query(
      `INSERT INTO "database_backup_settings" ("id", "enabled")
       VALUES (1, $1)
       ON CONFLICT ("id") DO UPDATE SET "enabled" = EXCLUDED."enabled"`,
      [enabled],
    );

    this.scheduledBackupEnabled = enabled;
    this.tryApplyScheduledBackupState(enabled);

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
      const timestamp = formatTimestamp(new Date(), this.getTimezone());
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

      const uploaded = await uploadGzipBackupToDrive({
        drive,
        folderId,
        fileName,
        filePath: tempFilePath,
        description: `PostgreSQL backup for database ${dbConfig.database}`,
        appProperties: {
          backupType: 'postgres',
          dbName: dbConfig.database,
        },
      });

      const retentionDays = this.getRetentionDays();
      const deletedOldBackupsCount =
        retentionDays > 0
          ? await cleanupOldDriveBackups({
              drive,
              folderId,
              namePrefix: `db-backup-${sanitizedDbName}-`,
              strictNameRegex: this.getBackupNameRegex(sanitizedDbName),
              currentFileId: uploaded.id,
              retentionDays,
              logger: this.logger,
            })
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
      const items = await listRecentDriveBackups({
        drive,
        folderId,
        namePrefix: `db-backup-${sanitizedDbName}-`,
        strictNameRegex: this.getBackupNameRegex(sanitizedDbName),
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
    return process.env.DB_BACKUP_ENABLED?.trim().toLowerCase() !== 'false';
  }

  private tryApplyScheduledBackupState(enabled: boolean): boolean {
    if (!this.schedulerRegistry) {
      return false;
    }
    try {
      const job = this.schedulerRegistry.getCronJob(DATABASE_BACKUP_JOB_NAME);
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

  private getCronExpression(): string {
    return process.env.DB_BACKUP_CRON?.trim() || DEFAULT_CRON_EXPRESSION;
  }

  private getTimezone(): string {
    return process.env.DB_BACKUP_TIMEZONE?.trim() || DEFAULT_TIMEZONE;
  }

  private getRetentionDays(): number {
    return parseRetentionDays(
      process.env.DB_BACKUP_RETENTION_DAYS,
      DEFAULT_RETENTION_DAYS,
    );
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

  private getOAuthClientId(): string | undefined {
    return (
      process.env.DB_BACKUP_GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      undefined
    );
  }

  private getOAuthClientSecret(): string | undefined {
    return (
      process.env.DB_BACKUP_GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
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

  private getDriveClient() {
    return createDriveClient({
      folderId: this.getBackupFolderId(),
      oauthRefreshToken: this.getBackupOAuthRefreshToken(),
      oauthClientId: this.getOAuthClientId(),
      oauthClientSecret: this.getOAuthClientSecret(),
      missingFolderMessage:
        'Folder Google Drive belum dikonfigurasi. Isi GOOGLE_DRIVE_BACKUP_FOLDER_ID atau GOOGLE_DRIVE_FOLDER_ID.',
    });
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
}
