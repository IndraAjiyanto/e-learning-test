import { ConflictException } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { PassThrough } from 'node:stream';
import * as zlib from 'node:zlib';
import { DataSource } from 'typeorm';

const mockSpawn = jest.fn();
const mockDriveCreate = jest.fn();
const mockDriveList = jest.fn();
const mockDriveDelete = jest.fn();
const mockSetCredentials = jest.fn();

jest.mock('node:child_process', () => ({
  spawn: (...args: unknown[]): unknown => mockSpawn(...args),
}));

jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  SchedulerRegistry: class SchedulerRegistry {},
}));

jest.mock('googleapis', () => {
  class MockOAuth2 {
    setCredentials = mockSetCredentials;
  }
  class MockJWT {}
  return {
    google: {
      auth: {
        OAuth2: MockOAuth2,
        JWT: MockJWT,
      },
      drive: jest.fn(() => ({
        files: {
          create: mockDriveCreate,
          list: mockDriveList,
          delete: mockDriveDelete,
        },
      })),
    },
  };
});

import {
  DATABASE_BACKUP_JOB_NAME,
  DatabaseBackupService,
} from './database-backup.service';

describe('DatabaseBackupService', () => {
  const originalEnv = process.env;
  let tempDir: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), 'db-backup-test-'),
    );
    process.env = {
      ...originalEnv,
      DB_HOST: 'localhost',
      DB_PORT: '5432',
      DB_USERNAME: 'postgres',
      DB_PASSWORD: 'secret',
      DB_NAME: 'e_learning_test',
      DB_BACKUP_ENABLED: 'true',
      DB_BACKUP_CRON: '0 3 * * *',
      DB_BACKUP_TIMEZONE: 'Asia/Jakarta',
      DB_BACKUP_RETENTION_DAYS: '30',
      DB_BACKUP_TEMP_DIR: tempDir,
      GOOGLE_OAUTH_CLIENT_ID: 'client-id',
      GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
      GOOGLE_OAUTH_REFRESH_TOKEN: 'refresh-token',
      GOOGLE_DRIVE_BACKUP_FOLDER_ID: 'backup-folder-123',
    };
    delete process.env.DB_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN;
  });

  afterEach(async () => {
    process.env = originalEnv;
    await fsPromises.rm(tempDir, { recursive: true, force: true });
  });

  function setupSuccessfulPgDump(
    sqlContent = '-- PostgreSQL database dump\nSELECT 1;\n',
  ) {
    mockSpawn.mockImplementation(() => {
      const proc = new EventEmitter() as EventEmitter & {
        stdout: PassThrough;
        stderr: PassThrough;
        killed: boolean;
        exitCode: number | null;
        kill: jest.Mock;
      };
      proc.stdout = new PassThrough();
      proc.stderr = new PassThrough();
      proc.killed = false;
      proc.exitCode = null;
      proc.kill = jest.fn(() => {
        proc.killed = true;
      });

      process.nextTick(() => {
        proc.stdout.end(Buffer.from(sqlContent, 'utf8'));
        proc.exitCode = 0;
        proc.emit('close', 0);
      });

      return proc;
    });
  }

  it('mengembalikan status konfigurasi saat ini tanpa membocorkan kredensial', () => {
    const service = new DatabaseBackupService();
    const status = service.getStatus();

    expect(status).toEqual({
      enabled: true,
      cron: '0 3 * * *',
      timezone: 'Asia/Jakarta',
      retentionDays: 30,
      isRunning: false,
      driveFolderConfigured: true,
      driveAuthConfigured: true,
      lastRun: null,
    });
  });

  it('menerima token khusus backup meski token Google Slides tidak tersedia', () => {
    delete process.env.GOOGLE_OAUTH_REFRESH_TOKEN;
    process.env.DB_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN = 'backup-refresh-token';

    const service = new DatabaseBackupService();

    expect(service.getStatus().driveAuthConfigured).toBe(true);
  });

  it('menghentikan cron job saat status cron dinonaktifkan', async () => {
    process.env.DB_BACKUP_ENABLED = 'false';
    const stop = jest.fn();
    const getCronJob = jest.fn().mockReturnValue({ stop });
    const schedulerRegistry = {
      getCronJob,
    } as unknown as SchedulerRegistry;

    const service = new DatabaseBackupService(schedulerRegistry);
    await service.onModuleInit();
    service.onApplicationBootstrap();

    expect(getCronJob).toHaveBeenCalledWith(DATABASE_BACKUP_JOB_NAME);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('memulihkan status cron tersimpan dan menerapkan perubahan ke scheduler', async () => {
    const start = jest.fn();
    const stop = jest.fn();
    const schedulerRegistry = {
      getCronJob: jest.fn().mockReturnValue({ start, stop }),
    } as unknown as SchedulerRegistry;
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ enabled: true }])
      .mockResolvedValueOnce([]);
    const dataSource = { query } as unknown as DataSource;
    const service = new DatabaseBackupService(schedulerRegistry, dataSource);

    await service.onModuleInit();
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining(
        'CREATE TABLE IF NOT EXISTS "database_backup_settings"',
      ),
    );
    expect(service.getStatus().enabled).toBe(true);

    service.onApplicationBootstrap();
    await service.setScheduledBackupEnabled(false);

    expect(stop).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining('ON CONFLICT ("id") DO UPDATE'),
      [false],
    );
    expect(service.getStatus().enabled).toBe(false);
  });

  it('melakukan pg_dump terkompresi gzip, upload ke Google Drive, membersihkan backup lama & file temp', async () => {
    setupSuccessfulPgDump('-- dump ok\nCREATE TABLE test (id int);\n');
    process.env.DB_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN =
      'backup-specific-refresh-token';

    let uploadedBuffer: Buffer | null = null;
    mockDriveCreate.mockImplementation(
      async (params: {
        requestBody: { name: string; parents: string[] };
        media: { body: fs.ReadStream };
      }) => {
        const chunks: Buffer[] = [];
        for await (const chunk of params.media.body) {
          chunks.push(
            Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)),
          );
        }
        uploadedBuffer = Buffer.concat(chunks);
        return {
          data: {
            id: 'new-file-id',
            name: params.requestBody.name,
            webViewLink: 'https://drive.google.com/file/d/new-file-id/view',
            createdTime: new Date().toISOString(),
          },
        };
      },
    );

    const oldDate = new Date(
      Date.now() - 40 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const recentDate = new Date(
      Date.now() - 5 * 24 * 60 * 60 * 1000,
    ).toISOString();

    mockDriveList.mockResolvedValue({
      data: {
        files: [
          {
            id: 'new-file-id',
            name: 'db-backup-e_learning_test-2026-12-15_03-00-00.sql.gz',
            createdTime: new Date().toISOString(),
          },
          {
            id: 'expired-backup-id',
            name: 'db-backup-e_learning_test-2026-10-01_03-00-00.sql.gz',
            createdTime: oldDate,
          },
          {
            id: 'recent-backup-id',
            name: 'db-backup-e_learning_test-2026-12-10_03-00-00.sql.gz',
            createdTime: recentDate,
          },
          {
            id: 'unrelated-file-id',
            name: 'db-backup-e_learning_test-notes.txt',
            createdTime: oldDate,
          },
        ],
      },
    });
    mockDriveDelete.mockResolvedValue({});

    const service = new DatabaseBackupService();
    const result = await service.runBackup('manual');

    expect(mockSetCredentials).toHaveBeenCalledWith({
      refresh_token: 'backup-specific-refresh-token',
    });
    expect(result.fileId).toBe('new-file-id');
    expect(result.folderId).toBe('backup-folder-123');
    expect(result.fileName).toMatch(
      /^db-backup-e_learning_test-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.sql\.gz$/,
    );
    expect(result.deletedOldBackupsCount).toBe(1);
    expect(mockDriveDelete).toHaveBeenCalledTimes(1);
    expect(mockDriveDelete).toHaveBeenCalledWith({
      fileId: 'expired-backup-id',
      supportsAllDrives: true,
    });

    // Pastikan isi yang diunggah valid gzip berisi SQL dump
    expect(uploadedBuffer).not.toBeNull();
    const decompressed = zlib.gunzipSync(uploadedBuffer!).toString('utf8');
    expect(decompressed).toContain('CREATE TABLE test');

    // Pastikan file sementara sudah dihapus
    const remainingTempFiles = await fsPromises.readdir(tempDir);
    expect(remainingTempFiles).toHaveLength(0);

    // Pastikan status terakhir tercatat
    expect(service.getStatus().lastRun).toMatchObject({
      status: 'success',
      trigger: 'manual',
      fileId: 'new-file-id',
      deletedOldBackupsCount: 1,
    });
  });

  it('menolak eksekusi paralel saat backup masih berjalan', async () => {
    let resolveDump!: () => void;
    let markSpawned!: () => void;
    const spawnedPromise = new Promise<void>((resolve) => {
      markSpawned = resolve;
    });

    mockSpawn.mockImplementation(() => {
      const proc = new EventEmitter() as EventEmitter & {
        stdout: PassThrough;
        stderr: PassThrough;
        killed: boolean;
        exitCode: number | null;
        kill: jest.Mock;
      };
      proc.stdout = new PassThrough();
      proc.stderr = new PassThrough();
      proc.killed = false;
      proc.exitCode = null;
      proc.kill = jest.fn();

      resolveDump = () => {
        proc.stdout.end(Buffer.from('-- done\n', 'utf8'));
        proc.exitCode = 0;
        proc.emit('close', 0);
      };
      markSpawned();
      return proc;
    });

    mockDriveCreate.mockResolvedValue({
      data: { id: 'drive-1', name: 'backup.sql.gz' },
    });
    mockDriveList.mockResolvedValue({ data: { files: [] } });

    const service = new DatabaseBackupService();
    const firstRun = service.runBackup('manual');
    await spawnedPromise;

    await expect(service.runBackup('manual')).rejects.toThrow(
      ConflictException,
    );

    resolveDump();
    await firstRun;
  });

  it('membersihkan file temp dan mencatat kegagalan saat pg_dump keluar dengan error', async () => {
    mockSpawn.mockImplementation(() => {
      const proc = new EventEmitter() as EventEmitter & {
        stdout: PassThrough;
        stderr: PassThrough;
        killed: boolean;
        exitCode: number | null;
        kill: jest.Mock;
      };
      proc.stdout = new PassThrough();
      proc.stderr = new PassThrough();
      proc.killed = false;
      proc.exitCode = null;
      proc.kill = jest.fn();

      process.nextTick(() => {
        proc.stderr.end(
          Buffer.from('FATAL: password authentication failed', 'utf8'),
        );
        proc.stdout.end();
        proc.exitCode = 1;
        proc.emit('close', 1);
      });

      return proc;
    });

    const service = new DatabaseBackupService();
    await expect(service.runBackup('cron')).rejects.toThrow(
      /pg_dump berhenti dengan kode 1/,
    );

    const remainingTempFiles = await fsPromises.readdir(tempDir);
    expect(remainingTempFiles).toHaveLength(0);
    expect(service.getStatus().lastRun).toMatchObject({
      status: 'failed',
      trigger: 'cron',
    });
  });

  it('melempar error jelas jika folder Google Drive belum dikonfigurasi', async () => {
    delete process.env.GOOGLE_DRIVE_BACKUP_FOLDER_ID;
    delete process.env.GOOGLE_DRIVE_FOLDER_ID;

    const service = new DatabaseBackupService();
    await expect(service.runBackup('manual')).rejects.toThrow(
      /Folder Google Drive belum dikonfigurasi/,
    );
  });

  it('tetap aman saat ENABLE_CRON=false tanpa SchedulerRegistry dan menyinkronkan status dari database', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([]) // CREATE TABLE
      .mockResolvedValueOnce([]) // INSERT ON CONFLICT
      .mockResolvedValueOnce([{ enabled: true }]) // SELECT initial
      .mockResolvedValueOnce([]) // setScheduledBackupEnabled(false)
      .mockResolvedValueOnce([{ enabled: true }]); // syncScheduledBackupEnabledFromDb
    const dataSource = { query } as unknown as DataSource;

    const service = new DatabaseBackupService(undefined, dataSource);
    await service.onModuleInit();
    expect(() => service.onApplicationBootstrap()).not.toThrow();
    expect(service.getStatus().enabled).toBe(true);

    await service.setScheduledBackupEnabled(false);
    expect(service.getStatus().enabled).toBe(false);

    await service.syncScheduledBackupEnabledFromDb();
    expect(service.getStatus().enabled).toBe(true);
  });
});
