import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Maintenance } from 'src/entities/maintenance.entity';
import { UpdateMaintenanceDto } from './dto/update-maintenance.dto';

export interface MaintenanceNoticeView {
  id: string;
  isActive: boolean;
  title: string;
  message: string;
  startTimeIso: string | null;
  endTimeIso: string | null;
  formattedDate: string;
  formattedTime: string;
  formattedRange: string;
  updatedAtIso: string;
}

const DEFAULT_TITLE = 'Pemberitahuan Jadwal Maintenance';
const DEFAULT_MESSAGE =
  'Sistem akan menjalani pemeliharaan dan pembaruan layanan pada jadwal yang tertera. Mohon simpan pekerjaan Anda sebelum waktu maintenance dimulai karena akses layanan berpotensi terganggu sementara.';

export type SupportedLang = 'id' | 'en' | 'ja';

export interface ScheduleLocaleConfig {
  intlLocale: string;
  dateUnset: string;
  timeUnset: string;
  rangeUnset: string;
  untilPrefix: string;
  untilSuffix: string;
  startsPrefix: string;
  startsSuffix: string;
  estEndPrefix: string;
  estEndSuffix: string;
}

export const SCHEDULE_LOCALE_TEXT: Record<SupportedLang, ScheduleLocaleConfig> =
  {
    id: {
      intlLocale: 'id-ID',
      dateUnset: 'Tanggal belum ditentukan',
      timeUnset: 'Jam belum ditentukan',
      rangeUnset: 'Waktu belum ditentukan',
      untilPrefix: 'Sampai ',
      untilSuffix: '',
      startsPrefix: 'Mulai ',
      startsSuffix: '',
      estEndPrefix: 'Estimasi selesai ',
      estEndSuffix: '',
    },
    en: {
      intlLocale: 'en-US',
      dateUnset: 'Date not set',
      timeUnset: 'Time not set',
      rangeUnset: 'Time not set',
      untilPrefix: 'Until ',
      untilSuffix: '',
      startsPrefix: 'Starts ',
      startsSuffix: '',
      estEndPrefix: 'Est. end ',
      estEndSuffix: '',
    },
    ja: {
      intlLocale: 'ja-JP',
      dateUnset: '日時未定',
      timeUnset: '時間未定',
      rangeUnset: '日時未定',
      untilPrefix: '',
      untilSuffix: 'まで',
      startsPrefix: '',
      startsSuffix: ' 開始',
      estEndPrefix: '',
      estEndSuffix: ' 終了予定',
    },
  };

export function normalizeLang(lang?: string): SupportedLang {
  if (lang === 'en' || lang === 'ja' || lang === 'id') {
    return lang;
  }
  return 'id';
}

@Injectable()
export class MaintenanceService {
  private cachedRecord: Maintenance | null | undefined = undefined;
  // Cache per instance. Dengan beberapa replica (Docker), perubahan dari Super
  // Admin hanya meng-update cache instance yang menerima request, jadi cache
  // diberi TTL supaya instance lain ikut menampilkan banner terbaru.
  private cachedAt = 0;
  private static readonly CACHE_TTL_MS = 30_000;

  constructor(
    @InjectRepository(Maintenance)
    private readonly maintenanceRepo: Repository<Maintenance>,
  ) {}

  private async getRecord(): Promise<Maintenance | null> {
    if (
      this.cachedRecord !== undefined &&
      Date.now() - this.cachedAt < MaintenanceService.CACHE_TTL_MS
    ) {
      return this.cachedRecord;
    }
    const [record] = await this.maintenanceRepo.find({
      order: { updatedAt: 'DESC' },
      take: 1,
    });
    this.cachedRecord = record ?? null;
    this.cachedAt = Date.now();
    return this.cachedRecord;
  }

  async getSettings(): Promise<Partial<Maintenance>> {
    const record = await this.getRecord();
    if (record) {
      return record;
    }
    return {
      isActive: false,
      title: DEFAULT_TITLE,
      message: DEFAULT_MESSAGE,
      startTime: null,
      endTime: null,
      updatedBy: null,
    };
  }

  async getActiveNotice(
    lang: string = 'id',
  ): Promise<MaintenanceNoticeView | null> {
    const record = await this.getRecord();
    if (!record || !record.isActive) {
      return null;
    }

    const activeLang = normalizeLang(lang);

    return {
      id: record.id,
      isActive: record.isActive,
      title: record.title || DEFAULT_TITLE,
      message: record.message || DEFAULT_MESSAGE,
      startTimeIso: record.startTime
        ? new Date(record.startTime).toISOString()
        : null,
      endTimeIso: record.endTime
        ? new Date(record.endTime).toISOString()
        : null,
      formattedDate: this.formatScheduleDate(
        record.startTime,
        record.endTime,
        activeLang,
      ),
      formattedTime: this.formatScheduleTime(
        record.startTime,
        record.endTime,
        activeLang,
      ),
      formattedRange: this.formatScheduleRange(
        record.startTime,
        record.endTime,
        activeLang,
      ),
      updatedAtIso: record.updatedAt
        ? new Date(record.updatedAt).toISOString()
        : new Date().toISOString(),
    };
  }

  async saveSettings(
    dto: UpdateMaintenanceDto,
    username?: string,
  ): Promise<Maintenance> {
    const hasIsActiveInput =
      dto.isActive !== undefined &&
      dto.isActive !== null &&
      dto.isActive !== '';
    const parsedIsActive =
      dto.isActive === true ||
      dto.isActive === 'true' ||
      dto.isActive === 'on' ||
      dto.isActive === '1';

    const title = (dto.title || '').trim() || DEFAULT_TITLE;
    const message = (dto.message || '').trim() || DEFAULT_MESSAGE;

    const startTime = this.parseDateTime(dto.startTime, 'Start time');
    const endTime = this.parseDateTime(dto.endTime, 'End time');

    if (startTime && endTime && endTime.getTime() < startTime.getTime()) {
      throw new BadRequestException(
        'End time cannot be earlier than start time.',
      );
    }

    let record = await this.getRecord();
    const isActive = hasIsActiveInput
      ? parsedIsActive
      : (record?.isActive ?? false);

    if (!record) {
      record = this.maintenanceRepo.create({
        isActive,
        title,
        message,
        startTime,
        endTime,
        updatedBy: username || null,
      });
    } else {
      record.isActive = isActive;
      record.title = title;
      record.message = message;
      record.startTime = startTime;
      record.endTime = endTime;
      record.updatedBy = username || record.updatedBy;
    }

    const saved = await this.maintenanceRepo.save(record);
    this.cachedRecord = saved;
    this.cachedAt = Date.now();
    return saved;
  }

  async toggleActive(
    isActive: boolean,
    username?: string,
  ): Promise<Maintenance> {
    let record = await this.getRecord();
    if (!record) {
      record = this.maintenanceRepo.create({
        isActive,
        title: DEFAULT_TITLE,
        message: DEFAULT_MESSAGE,
        startTime: null,
        endTime: null,
        updatedBy: username || null,
      });
    } else {
      record.isActive = isActive;
      record.updatedBy = username || record.updatedBy;
    }

    const saved = await this.maintenanceRepo.save(record);
    this.cachedRecord = saved;
    this.cachedAt = Date.now();
    return saved;
  }

  private parseDateTime(value: string | undefined, label: string): Date | null {
    const trimmed = (value || '').trim();
    if (!trimmed) return null;

    // Input datetime-local tidak membawa offset zona waktu; tafsirkan sebagai WIB (+07:00)
    // agar jadwal tidak bergeser saat server berjalan di zona waktu UTC.
    let normalized = trimmed;
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
      normalized = `${trimmed}:00+07:00`;
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
      normalized = `${trimmed}+07:00`;
    }

    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`${label} is invalid.`);
    }
    return parsed;
  }

  formatForDatetimeInput(date: Date | null | undefined): string {
    if (!date) return '';
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return '';

    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(d);

    const get = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === type)?.value ?? '';

    return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
  }

  formatScheduleSummary(
    start: Date | null | undefined,
    end: Date | null | undefined,
    lang: SupportedLang = 'id',
  ) {
    const referenceEnd = end
      ? new Date(end).getTime()
      : start
        ? new Date(start).getTime()
        : null;
    return {
      formattedDate: this.formatScheduleDate(start, end, lang),
      formattedTime: this.formatScheduleTime(start, end, lang),
      formattedRange: this.formatScheduleRange(start, end, lang),
      hasSchedule: Boolean(start || end),
      isPast: referenceEnd !== null && Date.now() > referenceEnd,
    };
  }

  private formatScheduleDate(
    start: Date | null | undefined,
    end: Date | null | undefined,
    lang: SupportedLang = 'id',
  ): string {
    const t = SCHEDULE_LOCALE_TEXT[lang];
    if (!start && !end) return t.dateUnset;

    const fullDateFmt = new Intl.DateTimeFormat(t.intlLocale, {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });
    const shortDateFmt = new Intl.DateTimeFormat(t.intlLocale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });

    if (start && end) {
      const startShort = shortDateFmt.format(start);
      const endShort = shortDateFmt.format(end);
      if (startShort === endShort) {
        return fullDateFmt.format(start);
      }
      return `${startShort} - ${endShort}`;
    }

    if (start) {
      return fullDateFmt.format(start);
    }

    return `${t.untilPrefix}${fullDateFmt.format(end!)}${t.untilSuffix}`;
  }

  private formatScheduleTime(
    start: Date | null | undefined,
    end: Date | null | undefined,
    lang: SupportedLang = 'id',
  ): string {
    const t = SCHEDULE_LOCALE_TEXT[lang];
    if (!start && !end) return t.timeUnset;

    const timeFmt = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    });

    if (start && end) {
      const startTime = timeFmt.format(start).replace('.', ':');
      const endTime = timeFmt.format(end).replace('.', ':');
      return `${startTime} - ${endTime} WIB`;
    }

    if (start) {
      const startTime = timeFmt.format(start).replace('.', ':');
      return `${t.startsPrefix}${startTime} WIB${t.startsSuffix}`;
    }

    const endTime = timeFmt.format(end!).replace('.', ':');
    return `${t.estEndPrefix}${endTime} WIB${t.estEndSuffix}`;
  }

  private formatScheduleRange(
    start: Date | null | undefined,
    end: Date | null | undefined,
    lang: SupportedLang = 'id',
  ): string {
    const t = SCHEDULE_LOCALE_TEXT[lang];
    if (!start && !end) return t.rangeUnset;

    const dateFmt = new Intl.DateTimeFormat(t.intlLocale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });
    const timeFmt = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    });

    if (start && end) {
      const startDay = dateFmt.format(start);
      const endDay = dateFmt.format(end);
      const startTime = timeFmt.format(start).replace('.', ':');
      const endTime = timeFmt.format(end).replace('.', ':');
      if (startDay === endDay) {
        return `${startDay}, ${startTime} - ${endTime} WIB`;
      }
      return `${startDay} ${startTime} - ${endDay} ${endTime} WIB`;
    }

    if (start) {
      const timeLabel = `${dateFmt.format(start)}, ${timeFmt.format(start).replace('.', ':')} WIB`;
      return `${t.startsPrefix}${timeLabel}${t.startsSuffix}`;
    }

    const timeLabel = `${dateFmt.format(end!)}, ${timeFmt.format(end!).replace('.', ':')} WIB`;
    return `${t.estEndPrefix}${timeLabel}${t.estEndSuffix}`;
  }
}
