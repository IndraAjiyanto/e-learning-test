import {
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
import { UpdateMaintenanceDto } from './dto/update-maintenance.dto';
import { MaintenanceService } from './maintenance.service';

@UseGuards(AuthenticatedGuard)
@Controller('maintenance')
export class MaintenanceController {
  constructor(private readonly maintenanceService: MaintenanceService) {}

  @Roles('super_admin')
  @Get()
  async index(@Req() req: Request, @Res() res: Response) {
    const settings = await this.maintenanceService.getSettings();
    const previewNotice = settings.isActive
      ? await this.maintenanceService.getActiveNotice()
      : null;
    const savedSchedule = this.maintenanceService.formatScheduleSummary(
      settings.startTime,
      settings.endTime,
    );

    res.render('super_admin/maintenance/index', {
      user: req.user,
      maintenance: settings,
      startTimeInput: this.maintenanceService.formatForDatetimeInput(
        settings.startTime,
      ),
      endTimeInput: this.maintenanceService.formatForDatetimeInput(
        settings.endTime,
      ),
      savedSchedule,
      previewNotice,
    });
  }

  @Roles('super_admin')
  @Post()
  async save(
    @Body() dto: UpdateMaintenanceDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      const user = req.user as { username?: string } | undefined;
      const saved = await this.maintenanceService.saveSettings(
        dto,
        user?.username,
      );
      flashToast(
        req,
        'Jadwal Maintenance Disimpan',
        saved.isActive
          ? 'Perubahan jadwal & konten pemberitahuan disimpan dan banner tetap aktif.'
          : 'Jadwal maintenance disimpan. Klik "Aktifkan Pemberitahuan" untuk menampilkannya.',
      );
    } catch (error: unknown) {
      const err = error as Error;
      flashToastError(
        req,
        'Gagal Menyimpan Maintenance',
        err.message ||
          'Terjadi kesalahan saat menyimpan pengaturan maintenance.',
      );
    }
    res.redirect('/maintenance');
  }

  @Roles('super_admin')
  @Post('toggle')
  async toggle(
    @Body('isActive') isActive: string | boolean,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      const user = req.user as { username?: string } | undefined;
      const nextState =
        isActive === true ||
        isActive === 'true' ||
        isActive === 'on' ||
        isActive === '1';
      await this.maintenanceService.toggleActive(nextState, user?.username);
      flashToast(
        req,
        nextState
          ? 'Pemberitahuan Maintenance Diaktifkan'
          : 'Pemberitahuan Maintenance Dinonaktifkan',
        nextState
          ? 'Banner jadwal maintenance sekarang tampil untuk pengunjung, User, dan Admin.'
          : 'Banner jadwal maintenance telah disembunyikan.',
      );
    } catch (error: unknown) {
      const err = error as Error;
      flashToastError(
        req,
        'Gagal Mengubah Status',
        err.message || 'Terjadi kesalahan saat mengubah status maintenance.',
      );
    }
    res.redirect('/maintenance');
  }
}
