import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { DatabaseBackupService } from './database-backup.service';
import { BackupStatus } from './drive-backup.helper';
import { PublicBackupService } from './public-backup.service';

@UseGuards(AuthenticatedGuard)
@Roles('super_admin')
@Controller('database-backup')
export class DatabaseBackupController {
  constructor(
    private readonly databaseBackupService: DatabaseBackupService,
    private readonly publicBackupService: PublicBackupService,
  ) {}

  @Get()
  async index(@Req() req: Request, @Res() res: Response) {
    await Promise.all([
      this.databaseBackupService.syncScheduledBackupEnabledFromDb(),
      this.publicBackupService.syncScheduledBackupEnabledFromDb(),
    ]);
    const dbStatus = this.databaseBackupService.getStatus();
    const publicStatus = this.publicBackupService.getStatus();

    const [
      { items: backups, error: backupsError },
      { items: publicBackups, error: publicBackupsError },
    ] = await Promise.all([
      this.databaseBackupService.listRecentBackups(20),
      this.publicBackupService.listRecentBackups(20),
    ]);

    res.render('super_admin/database_backup/index', {
      user: req.user,
      status: dbStatus,
      lastRun: this.formatLastRun(dbStatus.lastRun, this.databaseBackupService),
      backups,
      backupsError,
      driveReady:
        dbStatus.driveFolderConfigured && dbStatus.driveAuthConfigured,
      publicStatus,
      publicLastRun: this.formatLastRun(
        publicStatus.lastRun,
        this.publicBackupService,
      ),
      publicBackups,
      publicBackupsError,
      publicDriveReady:
        publicStatus.driveFolderConfigured && publicStatus.driveAuthConfigured,
    });
  }

  @Post('trigger')
  async triggerFromUi(@Req() req: Request, @Res() res: Response) {
    try {
      const result = await this.databaseBackupService.runBackup('manual');
      const sizeFormatted = this.databaseBackupService.formatBytes(
        result.sizeBytes,
      );
      flashToast(
        req,
        'Database Backup Successful',
        `File ${result.fileName} (${sizeFormatted}) was successfully uploaded to Google Drive.`,
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'An error occurred while processing the database backup.';
      flashToastError(req, 'Database Backup Failed', message);
    }
    res.redirect('/database-backup');
  }

  @Post('schedule')
  async updateSchedule(
    @Body('enabled') enabled: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const shouldEnable = this.parseEnabledFlag(enabled);
    try {
      await this.databaseBackupService.setScheduledBackupEnabled(shouldEnable);
      flashToast(
        req,
        shouldEnable ? 'Backup Cron Enabled' : 'Backup Cron Disabled',
        shouldEnable
          ? 'Automatic database backup will run daily as scheduled.'
          : 'Automatic database backup has been disabled.',
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'An error occurred while updating the backup schedule.';
      flashToastError(req, 'Failed to Update Backup Schedule', message);
    }
    res.redirect('/database-backup');
  }

  @Post('public/trigger')
  async triggerPublicFromUi(@Req() req: Request, @Res() res: Response) {
    try {
      const result = await this.publicBackupService.runBackup('manual');
      const sizeFormatted = this.publicBackupService.formatBytes(
        result.sizeBytes,
      );
      flashToast(
        req,
        'Public Folder Backup Successful',
        `Archive ${result.fileName} (${result.fileCount} files, ${sizeFormatted}) was successfully uploaded to Google Drive.`,
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'An error occurred while processing the public folder backup.';
      flashToastError(req, 'Public Folder Backup Failed', message);
    }
    res.redirect('/database-backup');
  }

  @Post('public/schedule')
  async updatePublicSchedule(
    @Body('enabled') enabled: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const shouldEnable = this.parseEnabledFlag(enabled);
    try {
      await this.publicBackupService.setScheduledBackupEnabled(shouldEnable);
      flashToast(
        req,
        shouldEnable
          ? 'Public Folder Backup Cron Enabled'
          : 'Public Folder Backup Cron Disabled',
        shouldEnable
          ? 'Automatic public folder backup will run daily as scheduled.'
          : 'Automatic public folder backup has been disabled.',
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'An error occurred while updating the public folder backup schedule.';
      flashToastError(req, 'Failed to Update Backup Schedule', message);
    }
    res.redirect('/database-backup');
  }

  @Get('status')
  async getStatus() {
    await this.databaseBackupService.syncScheduledBackupEnabledFromDb();
    return this.databaseBackupService.getStatus();
  }

  @Post('run')
  async triggerBackup() {
    const result = await this.databaseBackupService.runBackup('manual');
    return {
      success: true,
      data: result,
    };
  }

  @Get('public/status')
  async getPublicStatus() {
    await this.publicBackupService.syncScheduledBackupEnabledFromDb();
    return this.publicBackupService.getStatus();
  }

  @Post('public/run')
  async triggerPublicBackup() {
    const result = await this.publicBackupService.runBackup('manual');
    return {
      success: true,
      data: result,
    };
  }

  private parseEnabledFlag(enabled: string): boolean {
    if (enabled !== 'true' && enabled !== 'false') {
      throw new BadRequestException('Invalid backup cron status.');
    }
    return enabled === 'true';
  }

  private formatLastRun(
    lastRun: BackupStatus['lastRun'],
    formatter: Pick<DatabaseBackupService, 'formatDisplayDate' | 'formatBytes'>,
  ) {
    if (!lastRun) return null;
    return {
      ...lastRun,
      atFormatted: formatter.formatDisplayDate(lastRun.at),
      sizeFormatted:
        typeof lastRun.sizeBytes === 'number'
          ? formatter.formatBytes(lastRun.sizeBytes)
          : '-',
    };
  }
}
