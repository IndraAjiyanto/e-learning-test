import { DynamicModule } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

/**
 * Cron (@Cron) hanya aktif kalau ScheduleModule.forRoot() di-import.
 *
 * Di Docker app dijalankan beberapa replika sekaligus. Kalau semua replika
 * menjalankan cron, job harian ikut jalan berkali-kali (mis. email pengingat
 * cicilan terkirim dobel). Set ENABLE_CRON=false di replika tambahan supaya
 * hanya satu container yang menjalankan cron. Default tetap menyala supaya
 * setup lama (PM2 1 instance, dev lokal) tidak berubah perilakunya.
 */
export const isCronEnabled = (): boolean =>
  (process.env.ENABLE_CRON ?? 'true').toLowerCase() !== 'false';

export const scheduleImports = (): DynamicModule[] =>
  isCronEnabled() ? [ScheduleModule.forRoot()] : [];
