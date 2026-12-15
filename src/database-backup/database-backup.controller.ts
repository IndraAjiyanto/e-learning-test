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

@UseGuards(AuthenticatedGuard)
@Roles('super_admin')
@Controller('database-backup')
export class DatabaseBackupController {
  constructor(private readonly databaseBackupService: DatabaseBackupService) {}

  @Get()
  async index(@Req() req: Request, @Res() res: Response) {
    const status = this.databaseBackupService.getStatus();
    const { items: backups, error: backupsError } =
      await this.databaseBackupService.listRecentBackups(20);

    const lastRun = status.lastRun
      ? {
          ...status.lastRun,
          atFormatted: this.databaseBackupService.formatDisplayDate(
            status.lastRun.at,
          ),
          sizeFormatted:
            typeof status.lastRun.sizeBytes === 'number'
              ? this.databaseBackupService.formatBytes(status.lastRun.sizeBytes)
              : '-',
        }
      : null;

    res.render('super_admin/database_backup/index', {
      user: req.user,
      status,
      lastRun,
      backups,
      backupsError,
      driveReady: status.driveFolderConfigured && status.driveAuthConfigured,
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
        'Backup Database Berhasil',
        `File ${result.fileName} (${sizeFormatted}) berhasil diunggah ke Google Drive.`,
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Terjadi kesalahan saat memproses backup database.';
      flashToastError(req, 'Backup Database Gagal', message);
    }
    res.redirect('/database-backup');
  }

  @Post('schedule')
  async updateSchedule(
    @Body('enabled') enabled: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (enabled !== 'true' && enabled !== 'false') {
      throw new BadRequestException('Status cron backup tidak valid.');
    }

    const shouldEnable = enabled === 'true';
    try {
      await this.databaseBackupService.setScheduledBackupEnabled(shouldEnable);
      flashToast(
        req,
        shouldEnable ? 'Cron Backup Diaktifkan' : 'Cron Backup Dinonaktifkan',
        shouldEnable
          ? 'Backup otomatis akan berjalan setiap hari sesuai jadwal.'
          : 'Backup otomatis pukul 03.00 WIB telah dinonaktifkan.',
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Terjadi kesalahan saat mengubah jadwal backup.';
      flashToastError(req, 'Gagal Mengubah Jadwal Backup', message);
    }
    res.redirect('/database-backup');
  }

  @Get('status')
  getStatus() {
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
}
