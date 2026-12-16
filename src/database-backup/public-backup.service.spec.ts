import { ConflictException } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import * as fs from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { DataSource } from 'typeorm';

const mockDriveCreate = jest.fn();
const mockDriveList = jest.fn();
const mockDriveDelete = jest.fn();
const mockSetCredentials = jest.fn();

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

import * as tarGzipHelper from './tar-gzip.helper';
import {
  PUBLIC_BACKUP_JOB_NAME,
  PublicBackupService,
} from './public-backup.service';

describe('PublicBackupService', () => {
  const originalEnv = process.env;
  let tempDir: string;
  let sourceDir: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), 'public-backup-temp-'),
    );
    sourceDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), 'public-backup-src-'),
    );
    process.env = {
      ...originalEnv,
      PUBLIC_BACKUP_ENABLED: 'true',
      PUBLIC_BACKUP_CRON: '0 4 * * *',
      PUBLIC_BACKUP_TIMEZONE: 'Asia/Jakarta',
      PUBLIC_BACKUP_RETENTION_DAYS: '7',
      PUBLIC_BACKUP_SOURCE_DIR: sourceDir,
      PUBLIC_BACKUP_TEMP_DIR: tempDir,
      GOOGLE_OAUTH_CLIENT_ID: 'client-id',
      GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
      PUBLIC_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN: 'public-refresh-token',
      GOOGLE_DRIVE_PUBLIC_BACKUP_FOLDER_ID: 'public-folder-456',
      GOOGLE_DRIVE_BACKUP_FOLDER_ID: 'db-folder-123',
    };
    delete process.env.GOOGLE_OAUTH_REFRESH_TOKEN;
    delete process.env.DB_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN;
  });

  afterEach(async () => {
    process.env = originalEnv;
    await fsPromises.rm(tempDir, { recursive: true, force: true });
    await fsPromises.rm(sourceDir, { recursive: true, force: true });
  });

  it('mengembalikan status konfigurasi saat ini dan memisahkan folder dari backup DB', () => {
    const service = new PublicBackupService();
    const status = service.getStatus();

    expect(status).toEqual({
      enabled: true,
      cron: '0 4 * * *',
      timezone: 'Asia/Jakarta',
      retentionDays: 7,
      isRunning: false,
      driveFolderConfigured: true,
      driveAuthConfigured: true,
      lastRun: null,
    });
  });

  it('tidak memakai GOOGLE_DRIVE_BACKUP_FOLDER_ID sebagai fallback agar folder DB dan public tetap terpisah', async () => {
    delete process.env.GOOGLE_DRIVE_PUBLIC_BACKUP_FOLDER_ID;
    const service = new PublicBackupService();

    expect(service.getStatus().driveFolderConfigured).toBe(false);
    await expect(service.runBackup('manual')).rejects.toThrow(
      /GOOGLE_DRIVE_PUBLIC_BACKUP_FOLDER_ID/,
    );
  });

  it('memulihkan status cron dari public_backup_settings dan menerapkan perubahan ke scheduler', async () => {
    const start = jest.fn();
    const stop = jest.fn();
    const getCronJob = jest.fn().mockReturnValue({ start, stop });
    const schedulerRegistry = {
      getCronJob,
    } as unknown as SchedulerRegistry;
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ enabled: true }])
      .mockResolvedValueOnce([]);
    const dataSource = { query } as unknown as DataSource;
    const service = new PublicBackupService(schedulerRegistry, dataSource);

    await service.onModuleInit();
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining(
        'CREATE TABLE IF NOT EXISTS "public_backup_settings"',
      ),
    );
    expect(getCronJob).not.toHaveBeenCalled();

    service.onApplicationBootstrap();
    expect(getCronJob).toHaveBeenCalledWith(PUBLIC_BACKUP_JOB_NAME);
    expect(start).toHaveBeenCalledTimes(1);

    await service.setScheduledBackupEnabled(false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(service.getStatus().enabled).toBe(false);
  });

  it('mengarsipkan folder public menjadi tar.gz, upload ke Drive, membersihkan backup lama & temp file', async () => {
    const nestedDir = path.join(sourceDir, 'asset', 'course');
    await fsPromises.mkdir(nestedDir, { recursive: true });
    await fsPromises.writeFile(
      path.join(nestedDir, 'cover.txt'),
      'hello-course-image',
    );
    const longFileName = `${'a'.repeat(110)}.pdf`;
    await fsPromises.writeFile(
      path.join(nestedDir, longFileName),
      'long-filename-pdf-content',
    );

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
            id: 'public-new-id',
            name: params.requestBody.name,
            webViewLink: 'https://drive.google.com/file/d/public-new-id/view',
            createdTime: new Date().toISOString(),
          },
        };
      },
    );

    const oldDate = new Date(
      Date.now() - 10 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const recentDate = new Date(
      Date.now() - 2 * 24 * 60 * 60 * 1000,
    ).toISOString();

    mockDriveList.mockResolvedValue({
      data: {
        files: [
          {
            id: 'public-new-id',
            name: 'public-backup-2026-12-16_04-00-00.tar.gz',
            createdTime: new Date().toISOString(),
          },
          {
            id: 'public-expired-id',
            name: 'public-backup-2026-12-01_04-00-00.tar.gz',
            createdTime: oldDate,
          },
          {
            id: 'public-recent-id',
            name: 'public-backup-2026-12-14_04-00-00.tar.gz',
            createdTime: recentDate,
          },
        ],
      },
    });
    mockDriveDelete.mockResolvedValue({});

    const service = new PublicBackupService();
    const result = await service.runBackup('manual');

    expect(mockSetCredentials).toHaveBeenCalledWith({
      refresh_token: 'public-refresh-token',
    });
    expect(result.folderId).toBe('public-folder-456');
    expect(result.fileCount).toBe(2);
    expect(result.fileName).toMatch(
      /^public-backup-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.tar\.gz$/,
    );
    expect(result.deletedOldBackupsCount).toBe(1);
    expect(mockDriveDelete).toHaveBeenCalledWith({
      fileId: 'public-expired-id',
      supportsAllDrives: true,
    });

    expect(uploadedBuffer).not.toBeNull();
    const tarText = zlib.gunzipSync(uploadedBuffer!).toString('utf8');
    expect(tarText).toContain('public/asset/course/cover.txt');
    expect(tarText).toContain('hello-course-image');
    expect(tarText).toContain(longFileName);
    expect(tarText).toContain('long-filename-pdf-content');

    const remainingTempFiles = await fsPromises.readdir(tempDir);
    expect(remainingTempFiles).toHaveLength(0);
  });

  it('menolak eksekusi paralel saat backup folder public masih berjalan', async () => {
    await fsPromises.writeFile(path.join(sourceDir, 'sample.png'), 'pngdata');

    let resolveUpload!: (val: unknown) => void;
    let markUploadStarted!: () => void;
    const uploadStarted = new Promise<void>((resolve) => {
      markUploadStarted = resolve;
    });

    mockDriveCreate.mockImplementation(
      async (params: { media: { body: fs.ReadStream } }) => {
        for await (const _chunk of params.media.body) {
          // drain stream
        }
        markUploadStarted();
        return new Promise((resolve) => {
          resolveUpload = resolve;
        });
      },
    );
    mockDriveList.mockResolvedValue({ data: { files: [] } });

    const service = new PublicBackupService();
    const firstRun = service.runBackup('manual');
    await uploadStarted;

    await expect(service.runBackup('manual')).rejects.toThrow(
      ConflictException,
    );

    resolveUpload({
      data: { id: 'done-id', name: 'public-backup-2026-12-16_04-00-00.tar.gz' },
    });
    await firstRun;
  });

  it('tetap aman saat ENABLE_CRON=false tanpa SchedulerRegistry dan sinkron dengan DB', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ enabled: true }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ enabled: false }]);
    const dataSource = { query } as unknown as DataSource;

    const service = new PublicBackupService(undefined, dataSource);
    await service.onModuleInit();
    expect(() => service.onApplicationBootstrap()).not.toThrow();
    expect(service.getStatus().enabled).toBe(true);

    await service.setScheduledBackupEnabled(true);
    await service.syncScheduledBackupEnabledFromDb();
    expect(service.getStatus().enabled).toBe(false);
  });

  it('menggunakan DB_BACKUP_GOOGLE_OAUTH_CLIENT saat fallback ke DB_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN', () => {
    delete process.env.PUBLIC_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN;
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    process.env.DB_BACKUP_GOOGLE_OAUTH_REFRESH_TOKEN = 'db-refresh-token';
    process.env.DB_BACKUP_GOOGLE_OAUTH_CLIENT_ID = 'db-client-id';
    process.env.DB_BACKUP_GOOGLE_OAUTH_CLIENT_SECRET = 'db-client-secret';

    const service = new PublicBackupService();
    expect(service.getStatus().driveAuthConfigured).toBe(true);
  });

  it('menggunakan gzip level 1 secara default dan mendukung override PUBLIC_BACKUP_GZIP_LEVEL', async () => {
    await fsPromises.writeFile(
      path.join(sourceDir, 'sample.txt'),
      'sample-content-'.repeat(20),
    );
    mockDriveCreate.mockResolvedValue({
      data: {
        id: 'public-gz-id',
        name: 'public-backup-2026-12-16_04-00-00.tar.gz',
      },
    });
    mockDriveList.mockResolvedValue({ data: { files: [] } });

    const archiveSpy = jest.spyOn(tarGzipHelper, 'createTarGzipArchive');
    try {
      const service = new PublicBackupService();
      await service.runBackup('manual');
      expect(archiveSpy).toHaveBeenLastCalledWith(
        sourceDir,
        'public',
        expect.any(String),
        { compressionLevel: 1 },
      );

      process.env.PUBLIC_BACKUP_GZIP_LEVEL = '3';
      await service.runBackup('manual');
      expect(archiveSpy).toHaveBeenLastCalledWith(
        sourceDir,
        'public',
        expect.any(String),
        { compressionLevel: 3 },
      );

      process.env.PUBLIC_BACKUP_GZIP_LEVEL = 'invalid';
      await service.runBackup('manual');
      expect(archiveSpy).toHaveBeenLastCalledWith(
        sourceDir,
        'public',
        expect.any(String),
        { compressionLevel: 1 },
      );
    } finally {
      archiveSpy.mockRestore();
    }
  });
});
