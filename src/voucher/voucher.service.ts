import { Injectable } from '@nestjs/common';
import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { Voucher } from 'src/entities/voucher.entity';
import { CreateVoucherDto } from './dto/create-voucher.dto';
import { UpdateVoucherDto } from './dto/update-voucher.dto';
import { VoucherMutationService } from './services/voucher-mutation.service';
import { VoucherQueryService } from './services/voucher-query.service';
import {
  ValidateVoucherApiPayload,
  VoucherApiValidateResult,
  VoucherDeleteResult,
  VoucherEditFormViewResult,
  VoucherFormOptionsViewData,
  VoucherIndexViewData,
  VoucherMutationResult,
  VoucherUsageStats,
  VoucherValidationResult,
} from './voucher.types';

export type { VoucherUsageStats };

/**
 * Facade modul voucher. Seluruh method publik lama dipertahankan untuk
 * kompatibilitas lintas-modul; logika dibagi ke sub-service query dan mutation.
 */
@Injectable()
export class VoucherService {
  constructor(
    private readonly queryService: VoucherQueryService,
    private readonly mutationService: VoucherMutationService,
  ) {}

  async findByCode(code: string): Promise<Voucher | null> {
    return this.queryService.findByCode(code);
  }

  async isCodeAvailable(code: string, excludeId?: string): Promise<boolean> {
    return this.queryService.isCodeAvailable(code, excludeId);
  }

  async create(dto: CreateVoucherDto): Promise<Voucher> {
    return this.mutationService.create(dto);
  }

  async createVoucher(dto: CreateVoucherDto): Promise<VoucherMutationResult> {
    return this.mutationService.createVoucher(dto);
  }

  async findAll(): Promise<Voucher[]> {
    return this.queryService.findAll();
  }

  async findUsersByIds(ids: string[]): Promise<User[]> {
    return this.queryService.findUsersByIds(ids);
  }

  async findAllUsers(): Promise<User[]> {
    return this.queryService.findAllUsers();
  }

  async findOne(id: string): Promise<Voucher> {
    return this.queryService.findOne(id);
  }

  async update(id: string, dto: UpdateVoucherDto): Promise<Voucher> {
    return this.mutationService.update(id, dto);
  }

  async updateVoucher(
    id: string,
    dto: UpdateVoucherDto,
  ): Promise<VoucherMutationResult> {
    return this.mutationService.updateVoucher(id, dto);
  }

  async remove(id: string): Promise<void> {
    return this.mutationService.remove(id);
  }

  async removeVoucher(id: string): Promise<VoucherDeleteResult> {
    return this.mutationService.removeVoucher(id);
  }

  async findAllCourses(): Promise<Course[]> {
    return this.queryService.findAllCourses();
  }

  async getUsageCountsMap(
    codes: string[],
  ): Promise<Map<string, VoucherUsageStats>> {
    return this.queryService.getUsageCountsMap(codes);
  }

  async getUsageForCode(code: string): Promise<VoucherUsageStats> {
    return this.queryService.getUsageForCode(code);
  }

  async countUsedByCode(code: string): Promise<number> {
    return this.queryService.countUsedByCode(code);
  }

  async getIndexViewData(): Promise<VoucherIndexViewData> {
    return this.queryService.getIndexViewData();
  }

  async getCreateFormViewData(): Promise<VoucherFormOptionsViewData> {
    return this.queryService.getCreateFormViewData();
  }

  async getEditFormViewData(id: string): Promise<VoucherEditFormViewResult> {
    return this.queryService.getEditFormViewData(id);
  }

  async validateVoucher(
    code: string,
    courseId: string,
    subtotal: number,
    userId?: string,
  ): Promise<VoucherValidationResult> {
    return this.queryService.validateVoucher(code, courseId, subtotal, userId);
  }

  async validateVoucherForApi(
    payload: ValidateVoucherApiPayload | null | undefined,
    userId?: string,
  ): Promise<VoucherApiValidateResult> {
    return this.queryService.validateVoucherForApi(payload, userId);
  }
}
