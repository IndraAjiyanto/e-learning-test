import { once } from 'node:events';
import * as fs from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { isMainThread, threadId, Worker } from 'node:worker_threads';
import * as zlib from 'node:zlib';

const TAR_BLOCK_SIZE = 512;
const FILE_CHUNK_SIZE = 64 * 1024;
const MAX_USTAR_NAME_BYTES = 100;
const MAX_USTAR_OCTAL_SIZE = 0o77777777777;

function writeOctal(
  buf: Buffer,
  offset: number,
  length: number,
  value: number,
): void {
  const octal = Math.max(0, Math.floor(value))
    .toString(8)
    .padStart(length - 1, '0');
  buf.write(octal.slice(-(length - 1)), offset, length - 1, 'ascii');
  buf[offset + length - 1] = 0;
}

function buildTarHeader(params: {
  name: string;
  size: number;
  mtimeMs: number;
  typeflag: '0' | '5' | 'x';
}): Buffer {
  const header = Buffer.alloc(TAR_BLOCK_SIZE);
  const nameBuf = Buffer.from(params.name, 'utf8');
  nameBuf.copy(header, 0, 0, Math.min(nameBuf.length, MAX_USTAR_NAME_BYTES));

  const mode = params.typeflag === '5' ? 0o755 : 0o644;
  writeOctal(header, 100, 8, mode);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, params.size);
  writeOctal(header, 136, 12, Math.floor(params.mtimeMs / 1000));

  // Checksum field must be spaces while calculating checksum
  header.fill(0x20, 148, 156);
  header[156] = params.typeflag.charCodeAt(0);
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');

  let checksum = 0;
  for (let i = 0; i < TAR_BLOCK_SIZE; i++) {
    checksum += header[i];
  }
  const chksumStr = checksum.toString(8).padStart(6, '0');
  header.write(chksumStr, 148, 6, 'ascii');
  header[154] = 0;
  header[155] = 0x20;

  return header;
}

function encodePaxRecord(key: string, value: string): Buffer {
  const payload = ` ${key}=${value}\n`;
  const payloadBytes = Buffer.byteLength(payload, 'utf8');
  let totalLen = String(payloadBytes).length + payloadBytes;
  while (String(totalLen).length + payloadBytes !== totalLen) {
    totalLen = String(totalLen).length + payloadBytes;
  }
  return Buffer.from(`${totalLen}${payload}`, 'utf8');
}

function createPaxHeaderBuffers(
  entryPath: string,
  size: number,
  mtimeMs: number,
): Buffer[] {
  const records: Buffer[] = [];
  if (Buffer.byteLength(entryPath, 'utf8') > MAX_USTAR_NAME_BYTES) {
    records.push(encodePaxRecord('path', entryPath));
  }
  if (size > MAX_USTAR_OCTAL_SIZE) {
    records.push(encodePaxRecord('size', String(size)));
  }
  if (!records.length) return [];

  const data = Buffer.concat(records);
  const paxHeader = buildTarHeader({
    name: `PaxHeader/${path.posix.basename(entryPath)}`.slice(
      0,
      MAX_USTAR_NAME_BYTES,
    ),
    size: data.length,
    mtimeMs,
    typeflag: 'x',
  });
  const remainder = data.length % TAR_BLOCK_SIZE;
  const padding =
    remainder === 0
      ? Buffer.alloc(0)
      : Buffer.alloc(TAR_BLOCK_SIZE - remainder);

  return [paxHeader, data, padding];
}

async function* generateTarStreamChunks(
  sourceDir: string,
  archiveRootName: string,
  statsOut: { fileCount: number },
): AsyncGenerator<Buffer> {
  const rootStat = await fsPromises.stat(sourceDir);
  if (!rootStat.isDirectory()) {
    throw new Error(`Path sumber backup bukan direktori: ${sourceDir}`);
  }

  async function* walkDirectory(
    currentDiskDir: string,
    currentArchiveDir: string,
  ): AsyncGenerator<Buffer> {
    const dirStat = await fsPromises.stat(currentDiskDir);
    const dirName = `${currentArchiveDir}/`;
    for (const buf of createPaxHeaderBuffers(dirName, 0, dirStat.mtimeMs)) {
      yield buf;
    }
    yield buildTarHeader({
      name: dirName,
      size: 0,
      mtimeMs: dirStat.mtimeMs,
      typeflag: '5',
    });

    const entries = await fsPromises.readdir(currentDiskDir, {
      withFileTypes: true,
    });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDiskDir, entry.name);
      const archivePath = `${currentArchiveDir}/${entry.name}`;

      if (entry.isDirectory()) {
        yield* walkDirectory(fullPath, archivePath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      let fileStat: fs.Stats;
      try {
        fileStat = await fsPromises.stat(fullPath);
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
          continue;
        }
        throw err;
      }
      if (!fileStat.isFile()) {
        continue;
      }

      const expectedSize = fileStat.size;
      statsOut.fileCount++;

      for (const buf of createPaxHeaderBuffers(
        archivePath,
        expectedSize,
        fileStat.mtimeMs,
      )) {
        yield buf;
      }
      yield buildTarHeader({
        name: archivePath,
        size: Math.min(expectedSize, MAX_USTAR_OCTAL_SIZE),
        mtimeMs: fileStat.mtimeMs,
        typeflag: '0',
      });

      // Menjaga framing byte tar tetap konsisten jika file berubah ukuran
      // atau terhapus di tengah proses streaming.
      let bytesWritten = 0;
      const readStream = fs.createReadStream(fullPath, {
        highWaterMark: FILE_CHUNK_SIZE,
      });
      try {
        for await (const chunk of readStream) {
          const bufChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          const remaining = expectedSize - bytesWritten;
          if (remaining <= 0) {
            readStream.destroy();
            break;
          }
          const slice =
            bufChunk.length > remaining
              ? bufChunk.subarray(0, remaining)
              : bufChunk;
          bytesWritten += slice.length;
          yield slice;
        }
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
          throw err;
        }
      }

      if (bytesWritten < expectedSize) {
        let missing = expectedSize - bytesWritten;
        while (missing > 0) {
          const padChunk = Math.min(missing, FILE_CHUNK_SIZE);
          yield Buffer.alloc(padChunk);
          missing -= padChunk;
        }
      }

      const remainder = expectedSize % TAR_BLOCK_SIZE;
      if (remainder !== 0) {
        yield Buffer.alloc(TAR_BLOCK_SIZE - remainder);
      }
    }
  }

  yield* walkDirectory(sourceDir, archiveRootName);

  if (statsOut.fileCount === 0) {
    throw new Error(
      `Folder "${archiveRootName}" tidak memiliki file untuk di-backup.`,
    );
  }

  // Standard tar EOF: two 512-byte zero blocks
  yield Buffer.alloc(TAR_BLOCK_SIZE * 2);
}

export interface TarGzipOptions {
  compressionLevel?: number;
  /**
   * Jalankan proses pembuatan arsip `.tar.gz` di Worker Thread terpisah agar
   * traversal ribuan file, penyusunan header TAR/PAX, checksum, dan kompresi
   * tidak membebani Main Thread (Event Loop HTTP).
   * Default: `true` saat dipanggil dari Main Thread.
   */
  useWorkerThread?: boolean;
  /**
   * Opsional: membatalkan proses worker lebih awal jika sinyal di-abort.
   */
  signal?: AbortSignal;
}

export interface TarGzipResult {
  fileCount: number;
  executedInWorker: boolean;
  workerThreadId: number;
}

export interface TarGzipWorkerData {
  sourceDir: string;
  archiveRootName: string;
  outputFilePath: string;
  options?: Pick<TarGzipOptions, 'compressionLevel'>;
  helperFilePath: string;
  helperFileUrl: string;
}

export type TarGzipWorkerResponse =
  | {
      ok: true;
      result: TarGzipResult;
    }
  | {
      ok: false;
      error: {
        name: string;
        message: string;
        code?: string;
        stack?: string;
      };
    };

const DEFAULT_GZIP_COMPRESSION_LEVEL = 6;

function normalizeCompressionLevel(requestedLevel?: number): number {
  return typeof requestedLevel === 'number' &&
    Number.isInteger(requestedLevel) &&
    requestedLevel >= 0 &&
    requestedLevel <= 9
    ? requestedLevel
    : DEFAULT_GZIP_COMPRESSION_LEVEL;
}

/**
 * Menjalankan streaming direktori ke file POSIX ustar `.tar.gz` langsung di thread pemanggil.
 * Digunakan oleh `tar-gzip.worker.ts` (atau sebagai fallback saat `useWorkerThread: false`).
 */
export async function createTarGzipArchiveInCurrentThread(
  sourceDir: string,
  archiveRootName: string,
  outputFilePath: string,
  options?: Pick<TarGzipOptions, 'compressionLevel'>,
): Promise<{ fileCount: number }> {
  // Validasi direktori sumber sebelum membuka writeStream agar tidak meninggalkan
  // file kosong atau file handle terbuka saat path sumber tidak valid.
  const rootStat = await fsPromises.stat(sourceDir);
  if (!rootStat.isDirectory()) {
    throw new Error(`Path sumber backup bukan direktori: ${sourceDir}`);
  }

  const stats = { fileCount: 0 };
  const tarStream = Readable.from(
    generateTarStreamChunks(sourceDir, archiveRootName, stats),
  );
  const level = normalizeCompressionLevel(options?.compressionLevel);
  const gzip = zlib.createGzip({ level });
  const writeStream = fs.createWriteStream(outputFilePath);

  try {
    await pipeline(tarStream, gzip, writeStream);
    return stats;
  } catch (err) {
    if (!writeStream.closed) {
      writeStream.destroy();
      await once(writeStream, 'close').catch(() => undefined);
    }
    throw err;
  }
}

function resolveWorkerAndHelperPaths(): {
  workerScriptPath: string;
  helperFilePath: string;
  helperFileUrl: string;
} {
  const compiledWorker = path.join(__dirname, 'tar-gzip.worker.js');
  const compiledHelper = path.join(__dirname, 'tar-gzip.helper.js');

  if (__filename.endsWith('.js') && fs.existsSync(compiledWorker)) {
    return {
      workerScriptPath: compiledWorker,
      helperFilePath: compiledHelper,
      helperFileUrl: pathToFileURL(compiledHelper).href,
    };
  }

  const tsWorker = path.join(__dirname, 'tar-gzip.worker.ts');
  const tsHelper = path.join(__dirname, 'tar-gzip.helper.ts');
  if (fs.existsSync(tsWorker)) {
    return {
      workerScriptPath: tsWorker,
      helperFilePath: tsHelper,
      helperFileUrl: pathToFileURL(tsHelper).href,
    };
  }

  return {
    workerScriptPath: compiledWorker,
    helperFilePath: compiledHelper,
    helperFileUrl: pathToFileURL(compiledHelper).href,
  };
}

function runTarGzipWorker(
  sourceDir: string,
  archiveRootName: string,
  outputFilePath: string,
  options?: TarGzipOptions,
): Promise<TarGzipResult> {
  if (options?.signal?.aborted) {
    return Promise.reject(new Error('Proses arsip tar.gz dibatalkan.'));
  }

  const { workerScriptPath, helperFilePath, helperFileUrl } =
    resolveWorkerAndHelperPaths();

  const payload: TarGzipWorkerData = {
    sourceDir,
    archiveRootName,
    outputFilePath,
    options: {
      compressionLevel: options?.compressionLevel,
    },
    helperFilePath,
    helperFileUrl,
  };

  return new Promise<TarGzipResult>((resolve, reject) => {
    let settled = false;
    const worker = new Worker(workerScriptPath, {
      workerData: payload,
      // Kosongkan execArgv agar worker tidak mewarisi flag debug/preload seperti
      // --inspect-brk atau register hook dari proses utama; redam warning ESM-reparse
      // saat Node 24 mengeksekusi file .ts secara langsung (mis. di Jest).
      execArgv: workerScriptPath.endsWith('.ts')
        ? ['--no-warnings=MODULE_TYPELESS_PACKAGE_JSON']
        : [],
    });

    const onAbort = () => {
      if (settled) return;
      settled = true;
      void worker.terminate();
      reject(new Error('Proses arsip tar.gz dibatalkan.'));
    };

    if (options?.signal) {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanupAbortListener = () => {
      if (options?.signal) {
        options.signal.removeEventListener('abort', onAbort);
      }
    };

    worker.on('message', (msg: TarGzipWorkerResponse) => {
      if (settled) return;
      settled = true;
      cleanupAbortListener();

      if (msg.ok) {
        resolve(msg.result);
        return;
      }

      const reconstructed = new Error(
        msg.error.message,
      ) as NodeJS.ErrnoException;
      reconstructed.name = msg.error.name || 'Error';
      if (msg.error.code) {
        reconstructed.code = msg.error.code;
      }
      if (msg.error.stack) {
        reconstructed.stack = msg.error.stack;
      }
      reject(reconstructed);
    });

    worker.on('error', (err: Error) => {
      if (settled) return;
      settled = true;
      cleanupAbortListener();
      reject(err);
    });

    worker.on('exit', (code: number) => {
      if (settled) return;
      settled = true;
      cleanupAbortListener();
      if (code !== 0) {
        reject(
          new Error(
            `Worker tar-gzip berhenti secara tidak terduga dengan kode exit ${code}.`,
          ),
        );
      } else {
        reject(
          new Error('Worker tar-gzip selesai tanpa mengirimkan hasil arsip.'),
        );
      }
    });
  });
}

/**
 * Mengarsipkan direktori menjadi file POSIX ustar `.tar.gz` dengan penggunaan memori konstan.
 * Secara default berjalan di Worker Thread terpisah ketika dipanggil dari Main Thread
 * sehingga Event Loop utama NestJS tetap responsif.
 */
export async function createTarGzipArchive(
  sourceDir: string,
  archiveRootName: string,
  outputFilePath: string,
  options?: TarGzipOptions,
): Promise<TarGzipResult> {
  const shouldUseWorker = isMainThread && options?.useWorkerThread !== false;

  if (!shouldUseWorker) {
    const { fileCount } = await createTarGzipArchiveInCurrentThread(
      sourceDir,
      archiveRootName,
      outputFilePath,
      options,
    );
    return {
      fileCount,
      executedInWorker: !isMainThread,
      workerThreadId: threadId,
    };
  }

  return runTarGzipWorker(sourceDir, archiveRootName, outputFilePath, options);
}
