import * as fsPromises from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { threadId as mainThreadId } from 'node:worker_threads';
import * as zlib from 'node:zlib';
import { createTarGzipArchive } from './tar-gzip.helper';

describe('createTarGzipArchive (Worker Thread)', () => {
  let tempDir: string;
  let sourceDir: string;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), 'tar-gzip-worker-out-'),
    );
    sourceDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), 'tar-gzip-worker-src-'),
    );
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, { recursive: true, force: true });
    await fsPromises.rm(sourceDir, { recursive: true, force: true });
  });

  it('menjalankan proses pengarsipan tar.gz di Worker Thread terpisah secara default', async () => {
    const nestedDir = path.join(sourceDir, 'uploads', 'materi');
    await fsPromises.mkdir(nestedDir, { recursive: true });
    await fsPromises.writeFile(
      path.join(nestedDir, 'modul-1.txt'),
      'konten-modul-belajar-1',
    );
    const longFileName = `${'materi-panjang-'.repeat(8)}.pdf`;
    await fsPromises.writeFile(
      path.join(nestedDir, longFileName),
      'isi-pdf-nama-panjang',
    );

    const outputFile = path.join(tempDir, 'archive-worker.tar.gz');
    const result = await createTarGzipArchive(sourceDir, 'public', outputFile, {
      compressionLevel: 1,
    });

    expect(result.fileCount).toBe(2);
    expect(result.executedInWorker).toBe(true);
    expect(result.workerThreadId).toBeGreaterThan(0);
    expect(result.workerThreadId).not.toBe(mainThreadId);

    const compressed = await fsPromises.readFile(outputFile);
    const tarText = zlib.gunzipSync(compressed).toString('utf8');
    expect(tarText).toContain('public/uploads/materi/modul-1.txt');
    expect(tarText).toContain('konten-modul-belajar-1');
    expect(tarText).toContain(longFileName);
    expect(tarText).toContain('isi-pdf-nama-panjang');
  });

  it('mendukung fallback eksekusi di thread saat ini ketika useWorkerThread=false', async () => {
    await fsPromises.writeFile(path.join(sourceDir, 'hello.txt'), 'world');
    const outputFile = path.join(tempDir, 'archive-inline.tar.gz');

    const result = await createTarGzipArchive(sourceDir, 'public', outputFile, {
      compressionLevel: 1,
      useWorkerThread: false,
    });

    expect(result.fileCount).toBe(1);
    expect(result.executedInWorker).toBe(false);
    expect(result.workerThreadId).toBe(mainThreadId);
  });

  it('meneruskan pesan error dengan akurat dari Worker Thread saat folder kosong', async () => {
    const outputFile = path.join(tempDir, 'empty.tar.gz');

    await expect(
      createTarGzipArchive(sourceDir, 'public', outputFile),
    ).rejects.toThrow('Folder "public" tidak memiliki file untuk di-backup.');
  });

  it('mempertahankan kode error ENOENT dari Worker Thread saat direktori sumber tidak ada', async () => {
    const missingDir = path.join(tempDir, 'tidak-ada-folder');
    const outputFile = path.join(tempDir, 'missing.tar.gz');

    await expect(
      createTarGzipArchive(missingDir, 'public', outputFile),
    ).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('dapat membatalkan Worker Thread melalui AbortSignal', async () => {
    await fsPromises.writeFile(path.join(sourceDir, 'data.txt'), 'isi-data');
    const outputFile = path.join(tempDir, 'aborted.tar.gz');
    const controller = new AbortController();
    controller.abort();

    await expect(
      createTarGzipArchive(sourceDir, 'public', outputFile, {
        signal: controller.signal,
      }),
    ).rejects.toThrow('Proses arsip tar.gz dibatalkan.');
  });
});
