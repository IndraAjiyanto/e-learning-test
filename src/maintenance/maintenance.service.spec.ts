import { BadRequestException } from '@nestjs/common';
import { MaintenanceService } from './maintenance.service';
import { Maintenance } from 'src/entities/maintenance.entity';
import { Repository } from 'typeorm';

describe('MaintenanceService', () => {
  let service: MaintenanceService;
  let repo: jest.Mocked<Repository<Maintenance>>;

  beforeEach(() => {
    repo = {
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((data) => ({ id: 'm-1', ...data }) as Maintenance),
      save: jest.fn((entity: Maintenance) =>
        Promise.resolve({
          ...entity,
          updatedAt: new Date('2026-12-11T10:00:00.000Z'),
        }),
      ),
    } as unknown as jest.Mocked<Repository<Maintenance>>;

    service = new MaintenanceService(repo);
  });

  it('returns inactive default settings when no record exists', async () => {
    const settings = await service.getSettings();
    expect(settings.isActive).toBe(false);
    expect(await service.getActiveNotice()).toBeNull();
  });

  it('saves active maintenance settings and returns active notice', async () => {
    const saved = await service.saveSettings(
      {
        isActive: 'true',
        title: 'Deploy v2.0',
        message: 'Akan ada downtime singkat.',
        startTime: '2026-12-11T22:00',
        endTime: '2026-12-11T23:00',
      },
      'superadmin',
    );

    expect(saved.isActive).toBe(true);
    expect(saved.title).toBe('Deploy v2.0');
    expect(saved.updatedBy).toBe('superadmin');

    const notice = await service.getActiveNotice();
    expect(notice).not.toBeNull();
    expect(notice?.title).toBe('Deploy v2.0');
    expect(notice?.formattedDate).toContain('Des 2026');
    expect(notice?.formattedTime).toBe('22:00 - 23:00 WIB');
    expect(notice?.formattedRange).toContain('22:00 - 23:00 WIB');
    expect(service.formatForDatetimeInput(saved.startTime)).toBe(
      '2026-12-11T22:00',
    );
    expect(service.formatForDatetimeInput(saved.endTime)).toBe(
      '2026-12-11T23:00',
    );
  });

  it('throws BadRequestException when endTime is earlier than startTime', async () => {
    await expect(
      service.saveSettings({
        isActive: true,
        title: 'Invalid Schedule',
        startTime: '2026-12-11T23:00',
        endTime: '2026-12-11T22:00',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('toggles maintenance status', async () => {
    await service.toggleActive(true, 'superadmin');
    expect(await service.getActiveNotice()).not.toBeNull();

    await service.toggleActive(false, 'superadmin');
    expect(await service.getActiveNotice()).toBeNull();
  });

  it('preserves existing isActive status when saveSettings omits isActive', async () => {
    await service.toggleActive(true, 'superadmin');

    const saved = await service.saveSettings(
      {
        title: 'Pembaruan Jadwal',
        message: 'Pesan baru.',
        startTime: '2026-12-12T22:00',
        endTime: '2026-12-12T23:00',
      },
      'superadmin',
    );

    expect(saved.isActive).toBe(true);
    expect(saved.title).toBe('Pembaruan Jadwal');
  });

  it('saves schedule-only payload using default static title and message', async () => {
    const saved = await service.saveSettings(
      {
        isActive: true,
        startTime: '2026-12-11T22:00',
        endTime: '2026-12-11T23:00',
      },
      'superadmin',
    );

    expect(saved.title).toBe('Pemberitahuan Jadwal Maintenance');
    expect(saved.message).toContain('Sistem akan menjalani pemeliharaan');
  });

  it('formats active notice schedule in id, en, and ja', async () => {
    await service.saveSettings(
      {
        isActive: true,
        startTime: '2026-12-11T22:00',
      },
      'superadmin',
    );

    const idNotice = await service.getActiveNotice('id');
    const enNotice = await service.getActiveNotice('en');
    const jaNotice = await service.getActiveNotice('ja');

    expect(idNotice?.formattedTime).toBe('Mulai 22:00 WIB');
    expect(enNotice?.formattedDate).toContain('Dec');
    expect(enNotice?.formattedTime).toBe('Starts 22:00 WIB');
    expect(jaNotice?.formattedTime).toBe('22:00 WIB 開始');
  });
});
