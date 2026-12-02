import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCoursesDto } from '../dto/create-courses.dto';
import { mapCreateProgram, mapUpdateProgram } from './create-course.mapper';

describe('create-course.mapper (Schedule & Location optional for non_bootcamp)', () => {
  const baseBody = {
    name: 'Starter Class React',
    group: 'https://chat.whatsapp.com/AbCdEf123',
    method: 'online',
    categoryId: '11111111-1111-4111-8111-111111111111',
    courseTypeId: '22222222-2222-4222-8222-222222222222',
    description_id: 'Deskripsi ID',
    description_en: 'Description EN',
    description_ja: '説明 JA',
    program_type: 'non_bootcamp',
  };

  it('omits schedule and location fields for free non_bootcamp and passes DTO validation', async () => {
    const dto = mapCreateProgram(
      {
        ...baseBody,
        paid_check: 'false',
        quota: '50',
      },
      { role: 'super_admin', id: 'admin-1' },
    );

    expect(dto.startDate).toBeUndefined();
    expect(dto.endDate).toBeUndefined();
    expect(dto.locations).toBeUndefined();
    expect(dto.locationLink).toBeUndefined();
    expect(dto.day).toBeUndefined();
    expect(dto.month).toBeUndefined();

    const instance = plainToInstance(CreateCoursesDto, dto);
    const errors = await validate(instance);
    expect(errors).toHaveLength(0);
  });

  it('omits schedule and location fields for paid non_bootcamp and passes DTO validation', async () => {
    const dto = mapCreateProgram(
      {
        ...baseBody,
        paid_check: 'true',
        price: '150000',
        promo: '100000',
        quota: '50',
      },
      { role: 'admin', id: 'admin-2' },
    );

    expect(dto.startDate).toBeUndefined();
    expect(dto.endDate).toBeUndefined();
    expect(dto.locations).toBeUndefined();
    expect(dto.day).toBeUndefined();
    expect(dto.month).toBeUndefined();

    const instance = plainToInstance(CreateCoursesDto, dto);
    const errors = await validate(instance);
    expect(errors).toHaveLength(0);
  });

  it('keeps schedule fields for bootcamp and validates day bounds on free bootcamp', async () => {
    const validDto = mapCreateProgram(
      {
        ...baseBody,
        program_type: 'bootcamp',
        paid_check: 'false',
        day: '5',
        time_start: '19:00',
        time_end: '21:00',
        start_registration: '2026-12-01',
        date_registration: '2026-12-10',
        startDate: '2026-12-15',
        endDate: '2026-12-20',
        lokasi_id: 'Jakarta',
        lokasi_en: 'Jakarta',
        lokasi_ja: 'ジャカルタ',
      },
      { role: 'super_admin', id: 'admin-1' },
    );

    expect(validDto.startDate).toBe('2026-12-15');
    expect(validDto.endDate).toBe('2026-12-20');
    expect(validDto.day).toBe(5);
    expect(validDto.month).toBe(0);

    const errors = await validate(plainToInstance(CreateCoursesDto, validDto));
    expect(errors).toHaveLength(0);

    const invalidDto = plainToInstance(CreateCoursesDto, {
      ...validDto,
      day: 0,
    });
    const invalidErrors = await validate(invalidDto);
    expect(invalidErrors.some((e) => e.property === 'day')).toBe(true);
  });

  it('does not reset month or day on mapUpdateProgram when programType is non_bootcamp', () => {
    const paidDto = mapUpdateProgram(
      {
        name: 'Updated Name',
        program_type: 'non_bootcamp',
        paid_check: 'true',
      },
      { role: 'admin', id: 'admin-1' },
    );
    expect(paidDto.day).toBeUndefined();
    expect(paidDto.month).toBeUndefined();

    const freeDto = mapUpdateProgram(
      {
        name: 'Updated Name',
        program_type: 'non_bootcamp',
        paid_check: 'false',
      },
      { role: 'admin', id: 'admin-1' },
    );
    expect(freeDto.day).toBeUndefined();
    expect(freeDto.month).toBeUndefined();
  });
});
