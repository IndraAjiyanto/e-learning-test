import 'dotenv/config';
import { DatabaseBackupService } from './database-backup.service';
import { BackupResult } from './drive-backup.helper';
import { PublicBackupService } from './public-backup.service';

function printBackupResult(label: string, result: BackupResult, extra?: string) {
  console.log(`✅ ${label} berhasil diunggah ke Google Drive:`);
  console.log(`- File Name : ${result.fileName}`);
  console.log(`- Drive ID  : ${result.fileId}`);
  console.log(`- Folder ID : ${result.folderId}`);
  console.log(`- Size      : ${result.sizeBytes} bytes`);
  if (extra) {
    console.log(extra);
  }
  if (result.webViewLink) {
    console.log(`- Drive URL : ${result.webViewLink}`);
  }
  console.log(
    `- Deleted Old Backups : ${result.deletedOldBackupsCount} file(s)`,
  );
  console.log(`- Duration  : ${result.durationMs} ms`);
}

async function main() {
  const target = (process.argv[2] || 'db').trim().toLowerCase();

  try {
    if (target === 'db' || target === 'all') {
      const dbService = new DatabaseBackupService();
      const dbResult = await dbService.runBackup('cli');
      printBackupResult('Database backup', dbResult);
    }

    if (target === 'public' || target === 'all') {
      const publicService = new PublicBackupService();
      const publicResult = await publicService.runBackup('cli');
      printBackupResult(
        'Public folder backup',
        publicResult,
        `- Files     : ${publicResult.fileCount}`,
      );
    }

    if (target !== 'db' && target !== 'public' && target !== 'all') {
      throw new Error(
        `Target backup "${target}" tidak dikenal. Gunakan: db, public, atau all.`,
      );
    }

    process.exit(0);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ Backup gagal: ${message}`);
    process.exit(1);
  }
}

void main();
