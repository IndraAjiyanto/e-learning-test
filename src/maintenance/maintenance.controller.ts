import {
  Body,
  Controller,
  Get,
  Optional,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { I18nService } from 'nestjs-i18n';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { UpdateMaintenanceDto } from './dto/update-maintenance.dto';
import {
  MaintenanceService,
  normalizeLang,
  SCHEDULE_LOCALE_TEXT,
  ScheduleLocaleConfig,
  SupportedLang,
} from './maintenance.service';

interface MaintenanceCopy {
  ariaLabel: string;
  badge: string;
  message: string;
  closeAriaLabel: string;
  closeTitle: string;
  startsIn: string;
  units: {
    day: string;
    days: string;
    hour: string;
    hours: string;
    minute: string;
    minutes: string;
  };
}

const FALLBACK_MAINTENANCE_COPY: Record<SupportedLang, MaintenanceCopy> = {
  en: {
    ariaLabel: 'Maintenance Schedule Notice',
    badge: 'Scheduled Maintenance',
    message: 'Please save your work; service may be temporarily disrupted.',
    closeAriaLabel: 'Close maintenance schedule notice',
    closeTitle: 'Close',
    startsIn: 'Starts in {duration}',
    units: {
      day: '{count} day',
      days: '{count} days',
      hour: '{count} hour',
      hours: '{count} hours',
      minute: '{count} minute',
      minutes: '{count} minutes',
    },
  },
  id: {
    ariaLabel: 'Pemberitahuan Jadwal Maintenance',
    badge: 'Jadwal Maintenance',
    message:
      'Harap simpan pekerjaan Anda; layanan berpotensi terganggu sementara.',
    closeAriaLabel: 'Tutup pemberitahuan jadwal maintenance',
    closeTitle: 'Tutup',
    startsIn: 'Dimulai dalam {duration}',
    units: {
      day: '{count} hari',
      days: '{count} hari',
      hour: '{count} jam',
      hours: '{count} jam',
      minute: '{count} menit',
      minutes: '{count} menit',
    },
  },
  ja: {
    ariaLabel: 'メンテナンス予定のお知らせ',
    badge: 'メンテナンス予定',
    message:
      '作業内容を保存してください。一時的にアクセスが不安定になる場合があります。',
    closeAriaLabel: 'メンテナンスのお知らせを閉じる',
    closeTitle: '閉じる',
    startsIn: '開始まで {duration}',
    units: {
      day: '{count}日',
      days: '{count}日',
      hour: '{count}時間',
      hours: '{count}時間',
      minute: '{count}分',
      minutes: '{count}分',
    },
  },
};

@UseGuards(AuthenticatedGuard)
@Controller('maintenance')
export class MaintenanceController {
  constructor(
    private readonly maintenanceService: MaintenanceService,
    @Optional() private readonly i18n?: I18nService,
  ) {}

  private buildPreviewLocales(): Record<
    SupportedLang,
    MaintenanceCopy & ScheduleLocaleConfig
  > {
    const langs: SupportedLang[] = ['id', 'en', 'ja'];
    const result = {} as Record<
      SupportedLang,
      MaintenanceCopy & ScheduleLocaleConfig
    >;

    for (const lang of langs) {
      const translated = this.i18n?.t('test.maintenance', { lang });
      const fallback = FALLBACK_MAINTENANCE_COPY[lang];
      const copy: MaintenanceCopy =
        translated && typeof translated === 'object'
          ? {
              ...fallback,
              ...(translated as Partial<MaintenanceCopy>),
              units: {
                ...fallback.units,
                ...((translated as Partial<MaintenanceCopy>).units ?? {}),
              },
            }
          : fallback;

      result[lang] = {
        ...copy,
        ...SCHEDULE_LOCALE_TEXT[lang],
      };
    }

    return result;
  }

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
    const cookies = req.cookies as { lang?: string } | undefined;
    const locals = res.locals as { lang?: string } | undefined;
    const previewDefaultLang = normalizeLang(
      cookies?.lang || locals?.lang || 'en',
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
      previewDefaultLang,
      previewLocales: this.buildPreviewLocales(),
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
          ? 'Perubahan jadwal maintenance disimpan dan banner tetap aktif.'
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
