import { Module } from '@nestjs/common';
import { scheduleImports } from 'src/common/config/schedule.config';
import { DatabaseBackupController } from './database-backup.controller';
import { DatabaseBackupService } from './database-backup.service';
import { PublicBackupService } from './public-backup.service';

@Module({
  imports: [...scheduleImports()],
  controllers: [DatabaseBackupController],
  providers: [DatabaseBackupService, PublicBackupService],
  exports: [DatabaseBackupService, PublicBackupService],
})
export class DatabaseBackupModule {}
