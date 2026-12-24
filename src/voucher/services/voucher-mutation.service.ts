import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { Voucher } from 'src/entities/voucher.entity';
import { CreateVoucherDto } from '../dto/create-voucher.dto';
import { UpdateVoucherDto } from '../dto/update-voucher.dto';
import {
  extractVoucherErrorMessage,
  isDuplicateVoucherCodeError,
  normalizeVoucherUpdateFormDto,
  parseVoucherBool,
  parseVoucherPercent,
  parseVoucherQuota,
  parseVoucherUuidList,
} from '../mappers/voucher.mapper';
import { VoucherDeleteResult, VoucherMutationResult } from '../voucher.types';
import { VoucherQueryService } from './voucher-query.service';

@Injectable()
export class VoucherMutationService {
  private readonly logger = new Logger(VoucherMutationService.name);

  constructor(
    @InjectRepository(Voucher)
    private readonly voucherRepository: Repository<Voucher>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly queryService: VoucherQueryService,
  ) {}

  // Buat voucher baru + assign daftar program & user
  async create(dto: CreateVoucherDto): Promise<Voucher> {
    if (!(await this.queryService.isCodeAvailable(dto.code_voucher))) {
      throw new ConflictException('Voucher code is already in use.');
    }

    const voucher = this.voucherRepository.create({
      code_voucher: dto.code_voucher,
      type: dto.type,
      percent:
        dto.type === 'discount' ? parseVoucherPercent(dto.percent) : null,
      quota: parseVoucherQuota(dto.quota),
      active: parseVoucherBool(dto.active),
    });

    const courseIds = parseVoucherUuidList(dto.courseIds);
    const userIds = parseVoucherUuidList(dto.allowed_user_ids);

    const [courses, allowedUsers] = await Promise.all([
      courseIds.length > 0
        ? this.courseRepository.findBy({ id: In(courseIds) })
        : Promise.resolve([]),
      userIds.length > 0
        ? this.userRepository.findBy({ id: In(userIds) })
        : Promise.resolve([]),
    ]);

    voucher.courses = courses;
    voucher.allowed_users = allowedUsers;

    return this.voucherRepository.save(voucher);
  }

  // Update voucher + sinkronisasi daftar program & user
  async update(id: string, dto: UpdateVoucherDto): Promise<Voucher> {
    const voucher = await this.queryService.findOne(id);

    if (dto.code_voucher !== undefined) {
      if (!(await this.queryService.isCodeAvailable(dto.code_voucher, id))) {
        throw new ConflictException('Voucher code is already in use.');
      }
      voucher.code_voucher = dto.code_voucher;
    }
    if (dto.type !== undefined) voucher.type = dto.type;
    if (dto.quota !== undefined) voucher.quota = parseVoucherQuota(dto.quota);
    if (dto.active !== undefined) voucher.active = parseVoucherBool(dto.active);

    // percent hanya disimpan jika type = 'discount'
    if (dto.type === 'discount') {
      voucher.percent = parseVoucherPercent(dto.percent) ?? voucher.percent;
    } else if (dto.type === 'free') {
      voucher.percent = null;
    }

    const [courses, allowedUsers] = await Promise.all([
      dto.courseIds !== undefined
        ? this.resolveCourses(dto.courseIds)
        : Promise.resolve(undefined),
      dto.allowed_user_ids !== undefined
        ? this.resolveUsers(dto.allowed_user_ids)
        : Promise.resolve(undefined),
    ]);

    if (courses !== undefined) {
      voucher.courses = courses;
    }
    if (allowedUsers !== undefined) {
      voucher.allowed_users = allowedUsers;
    }

    return this.voucherRepository.save(voucher);
  }

  // Hapus voucher (relasi di voucher_programs ikut terhapus via CASCADE)
  async remove(id: string): Promise<void> {
    const voucher = await this.queryService.findOne(id);
    await this.voucherRepository.remove(voucher);
  }

  async createVoucher(dto: CreateVoucherDto): Promise<VoucherMutationResult> {
    try {
      const voucher = await this.create(dto);
      return { status: 'ok', voucher };
    } catch (error: unknown) {
      if (isDuplicateVoucherCodeError(error)) {
        this.logger.warn(
          `Rejected: duplicate voucher code "${dto.code_voucher}"`,
        );
        return { status: 'duplicate' };
      }
      return {
        status: 'failed',
        message: extractVoucherErrorMessage(
          error,
          'The voucher could not be created. Please try again.',
        ),
      };
    }
  }

  async updateVoucher(
    id: string,
    dto: UpdateVoucherDto,
  ): Promise<VoucherMutationResult> {
    try {
      const voucher = await this.update(id, normalizeVoucherUpdateFormDto(dto));
      return { status: 'ok', voucher };
    } catch (error: unknown) {
      if (isDuplicateVoucherCodeError(error)) {
        this.logger.warn(
          `Rejected: duplicate voucher code "${dto.code_voucher}" on update ID ${id}`,
        );
        return { status: 'duplicate' };
      }
      const message = extractVoucherErrorMessage(
        error,
        'The voucher could not be updated. Please try again.',
      );
      this.logger.error(
        `Update voucher error (ID ${id}): ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
      return { status: 'failed', message };
    }
  }

  async removeVoucher(id: string): Promise<VoucherDeleteResult> {
    try {
      await this.remove(id);
      return { status: 'ok' };
    } catch (error: unknown) {
      return {
        status: 'failed',
        message: extractVoucherErrorMessage(error, 'Voucher gagal dihapus'),
      };
    }
  }

  private async resolveCourses(rawIds: unknown): Promise<Course[]> {
    const ids = parseVoucherUuidList(rawIds);
    return ids.length > 0 ? this.courseRepository.findBy({ id: In(ids) }) : [];
  }

  private async resolveUsers(rawIds: unknown): Promise<User[]> {
    const ids = parseVoucherUuidList(rawIds);
    return ids.length > 0 ? this.userRepository.findBy({ id: In(ids) }) : [];
  }
}
