import { parentPort, threadId, workerData } from 'node:worker_threads';
import type {
  TarGzipWorkerData,
  TarGzipWorkerResponse,
} from './tar-gzip.helper';

async function runWorker(): Promise<void> {
  if (!parentPort) {
    throw new Error('tar-gzip.worker harus dijalankan sebagai Worker Thread.');
  }

  const data = workerData as TarGzipWorkerData;

  try {
    // Mendukung hasil build CommonJS (`dist/*.js`) maupun eksekusi `.ts` native Node 24 (Jest / CLI).
    const moduleTarget =
      typeof require === 'function' ? data.helperFilePath : data.helperFileUrl;
    const helper = (await import(
      moduleTarget
    )) as typeof import('./tar-gzip.helper');

    const { fileCount } = await helper.createTarGzipArchiveInCurrentThread(
      data.sourceDir,
      data.archiveRootName,
      data.outputFilePath,
      data.options,
    );

    const response: TarGzipWorkerResponse = {
      ok: true,
      result: {
        fileCount,
        executedInWorker: true,
        workerThreadId: threadId,
      },
    };
    parentPort.postMessage(response);
  } catch (err: unknown) {
    const errorObj = err instanceof Error ? err : new Error(String(err));
    const errnoCode = (err as NodeJS.ErrnoException | undefined)?.code;

    const response: TarGzipWorkerResponse = {
      ok: false,
      error: {
        name: errorObj.name,
        message: errorObj.message,
        code: typeof errnoCode === 'string' ? errnoCode : undefined,
        stack: errorObj.stack,
      },
    };
    parentPort.postMessage(response);
  }
}

void runWorker();
