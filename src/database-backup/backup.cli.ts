import 'dotenv/config';
import { DatabaseBackupService } from './database-backup.service';

async function main() {
  const service = new DatabaseBackupService();
  try {
    const result = await service.runBackup('cli');
    console.log('✅ Database backup berhasil diunggah ke Google Drive:');
    console.log(`- File Name : ${result.fileName}`);
    console.log(`- Drive ID  : ${result.fileId}`);
    console.log(`- Folder ID : ${result.folderId}`);
    console.log(`- Size      : ${result.sizeBytes} bytes`);
    if (result.webViewLink) {
      console.log(`- Drive URL : ${result.webViewLink}`);
    }
    console.log(
      `- Deleted Old Backups : ${result.deletedOldBackupsCount} file(s)`,
    );
    console.log(`- Duration  : ${result.durationMs} ms`);
    process.exit(0);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ Database backup gagal: ${message}`);
    process.exit(1);
  }
}

void main();
