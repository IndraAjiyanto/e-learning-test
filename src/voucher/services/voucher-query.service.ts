import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, In, Repository } from 'typeorm';
import { Course } from 'src/entities/course.entity';
import { Payment } from 'src/entities/payment.entity';
import { User } from 'src/entities/user.entity';
import { Voucher } from 'src/entities/voucher.entity';
import {
  buildVoucherEditUsage,
  buildVoucherListItems,
  calculateVoucherDiscount,
  EMPTY_VOUCHER_USAGE,
  extractVoucherErrorMessage,
  isValidVoucherUuid,
  normalizePromoCode,
  normalizeVoucherCode,
  normalizeVoucherCodeKey,
} from '../mappers/voucher.mapper';
import {
  ValidateVoucherApiPayload,
  VoucherApiValidateResult,
  VoucherEditFormViewResult,
  VoucherFormOptionsViewData,
  VoucherIndexViewData,
  VoucherUsageStats,
  VoucherValidationResult,
} from '../voucher.types';

const INDEX_FALLBACK_ERROR =
  'Gagal memuat data voucher. Silakan periksa kembali data voucher atau hubungi administrator.';

@Injectable()
export class VoucherQueryService {
  private readonly logger = new Logger(VoucherQueryService.name);

  constructor(
    @InjectRepository(Voucher)
    private readonly voucherRepository: Repository<Voucher>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
  ) {}

  // Cari voucher berdasarkan kode tanpa membedakan besar/kecil huruf.
  async findByCode(code: string): Promise<Voucher | null> {
    const normalized = normalizeVoucherCode(code);
    if (!normalized) return null;
    return this.voucherRepository
      .createQueryBuilder('voucher')
      .where('LOWER(voucher.code_voucher) = LOWER(:code)', {
        code: normalized,
      })
      .getOne();
  }

  // True bila kode belum dipakai voucher lain. `excludeId` dipakai halaman edit
  // supaya voucher yang sedang diedit tidak dianggap bentrok dengan dirinya.
  async isCodeAvailable(code: string, excludeId?: string): Promise<boolean> {
    const existing = await this.findByCode(code);
    if (!existing) return true;
    return !!excludeId && existing.id === excludeId;
  }

  // Ambil semua voucher + relasi courses dan allowed_users
  async findAll(): Promise<Voucher[]> {
    return this.voucherRepository.find({
      relations: ['courses', 'allowed_users'],
      order: { createdAt: 'DESC' },
    });
  }

  // Ambil user tertentu berdasarkan IDs (hanya id & username untuk efisiensi)
  async findUsersByIds(ids: string[]): Promise<User[]> {
    if (!ids || ids.length === 0) return [];
    const validIds = ids.filter((id) => isValidVoucherUuid(id));
    if (validIds.length === 0) return [];

    return this.userRepository.find({
      select: ['id', 'username'],
      where: { id: In(validIds) },
    });
  }

  // Ambil daftar seluruh user untuk dropdown
  async findAllUsers(): Promise<User[]> {
    return this.userRepository.find({
      select: ['id', 'username', 'email'],
      order: { username: 'ASC' },
    });
  }

  // Ambil satu voucher + relasi courses dan allowed_users (untuk halaman edit)
  async findOne(id: string): Promise<Voucher> {
    const voucher = await this.voucherRepository.findOne({
      where: { id },
      relations: ['courses', 'allowed_users'],
    });
    if (!voucher) throw new NotFoundException('Voucher tidak ditemukan');
    return voucher;
  }

  // Ambil semua program untuk ditampilkan di search-select form
  async findAllCourses(): Promise<Course[]> {
    return this.courseRepository.find({
      select: ['id', 'name'],
      order: { name: 'ASC' },
    });
  }

  // Hitung jumlah penggunaan voucher (hanya payment yang berhasil / approved)
  async getUsageCountsMap(
    codes: string[],
  ): Promise<Map<string, VoucherUsageStats>> {
    const normalizedCodes = Array.from(
      new Set(
        (codes || [])
          .map((c) => normalizeVoucherCodeKey(c))
          .filter((c) => c.length > 0),
      ),
    );
    const result = new Map<string, VoucherUsageStats>();
    if (normalizedCodes.length === 0) return result;

    const rows = await this.paymentRepository
      .createQueryBuilder('payment')
      .select('LOWER(TRIM(payment.voucher_code))', 'code')
      .addSelect(
        `SUM(CASE WHEN payment.process = 'approved' THEN 1 ELSE 0 END)`,
        'approved',
      )
      .addSelect(
        `SUM(CASE WHEN payment.process = 'process' THEN 1 ELSE 0 END)`,
        'pending',
      )
      .where('payment.voucher_code IS NOT NULL')
      .andWhere("TRIM(payment.voucher_code) <> ''")
      .andWhere('payment.process != :rejected', { rejected: 'rejected' })
      .andWhere('LOWER(TRIM(payment.voucher_code)) IN (:...codes)', {
        codes: normalizedCodes,
      })
      .groupBy('LOWER(TRIM(payment.voucher_code))')
      .getRawMany<{
        code: string;
        approved: string;
        pending: string;
      }>();

    for (const row of rows) {
      const approved = Number(row.approved) || 0;
      const pending = Number(row.pending) || 0;
      result.set(row.code, {
        used: approved,
        approved,
        pending,
      });
    }

    return result;
  }

  async getUsageForCode(code: string): Promise<VoucherUsageStats> {
    const normalized = normalizeVoucherCodeKey(code);
    if (!normalized) return { ...EMPTY_VOUCHER_USAGE };
    const map = await this.getUsageCountsMap([normalized]);
    return map.get(normalized) ?? { ...EMPTY_VOUCHER_USAGE };
  }

  // Hitung penggunaan voucher hanya dari payment yang sudah berhasil (approved)
  async countUsedByCode(code: string): Promise<number> {
    const normalized = normalizeVoucherCodeKey(code);
    if (!normalized) return 0;
    return this.paymentRepository
      .createQueryBuilder('payment')
      .where('payment.voucher_code IS NOT NULL')
      .andWhere("TRIM(payment.voucher_code) <> ''")
      .andWhere('LOWER(TRIM(payment.voucher_code)) = :code', {
        code: normalized,
      })
      .andWhere('payment.process = :approved', { approved: 'approved' })
      .getCount();
  }

  async getIndexViewData(): Promise<VoucherIndexViewData> {
    try {
      const vouchersRaw = await this.findAll();
      const usageMap = await this.getUsageCountsMap(
        vouchersRaw.map((v) => v.code_voucher),
      );
      return {
        vouchers: buildVoucherListItems(vouchersRaw, usageMap),
      };
    } catch (error: unknown) {
      this.logger.error(
        'Error loading vouchers',
        error instanceof Error ? error.stack : String(error),
      );
      return {
        vouchers: [],
        fallbackError: INDEX_FALLBACK_ERROR,
      };
    }
  }

  async getCreateFormViewData(): Promise<VoucherFormOptionsViewData> {
    const [courses, users] = await Promise.all([
      this.findAllCourses(),
      this.findAllUsers(),
    ]);
    return { courses, users };
  }

  async getEditFormViewData(id: string): Promise<VoucherEditFormViewResult> {
    try {
      const voucher = await this.findOne(id);
      const [usageStats, courses, users] = await Promise.all([
        this.getUsageForCode(voucher.code_voucher),
        this.findAllCourses(),
        this.findAllUsers(),
      ]);
      return {
        status: 'ok',
        voucher,
        usage: buildVoucherEditUsage(voucher.quota, usageStats),
        courses,
        users,
      };
    } catch (error: unknown) {
      return {
        status: 'not_found',
        message: extractVoucherErrorMessage(error, 'Voucher tidak ditemukan'),
      };
    }
  }

  // Validasi voucher untuk frontend & checkout
  async validateVoucher(
    code: string,
    courseId: string,
    subtotal: number,
    userId?: string,
  ): Promise<VoucherValidationResult> {
    const voucher = await this.voucherRepository.findOne({
      where: { code_voucher: ILike(code), active: true },
      relations: ['courses', 'allowed_users'],
    });

    if (!voucher) {
      throw new Error('Voucher tidak ditemukan atau tidak aktif.');
    }

    if (voucher.quota !== null && voucher.quota !== undefined) {
      const usedCount = await this.countUsedByCode(voucher.code_voucher);
      if (usedCount >= voucher.quota) {
        throw new Error('Kuota voucher sudah habis.');
      }
    }

    // Jika courses ada isinya, pastikan courseId pembeli ada di daftar tersebut
    if (voucher.courses && voucher.courses.length > 0) {
      const isCourseValid = voucher.courses.some(
        (c) => String(c.id) === String(courseId),
      );
      if (!isCourseValid) {
        throw new Error('Voucher tidak berlaku untuk program ini.');
      }
    }

    if (userId) {
      // Pengecekan Targeted Voucher (Hanya user tertentu yang boleh pakai)
      if (voucher.allowed_users && voucher.allowed_users.length > 0) {
        const isUserAllowed = voucher.allowed_users.some(
          (u) => String(u.id) === String(userId),
        );
        if (!isUserAllowed) {
          throw new Error(
            'Anda tidak memiliki hak akses untuk menggunakan kode voucher ini.',
          );
        }
      }
    }

    const { discountAmount, finalTotal } = calculateVoucherDiscount(
      voucher,
      subtotal,
    );

    return {
      discountAmount,
      finalTotal,
      voucher,
    };
  }

  async validateVoucherForApi(
    payload: ValidateVoucherApiPayload | null | undefined,
    userId?: string,
  ): Promise<VoucherApiValidateResult> {
    try {
      const code = payload?.code;
      const courseId = payload?.courseId;
      const subtotal = payload?.subtotal;

      if (!code || !courseId || !subtotal) {
        return {
          statusCode: 400,
          body: { status: 'error', message: 'Data tidak lengkap' },
        };
      }

      if (!userId) {
        return {
          statusCode: 401,
          body: { status: 'error', message: 'Silakan login terlebih dahulu' },
        };
      }

      const promoCode = normalizePromoCode(String(code));
      const numericSubtotal = Number(subtotal);
      const result = await this.validateVoucher(
        promoCode,
        String(courseId),
        numericSubtotal,
        userId,
      );

      return {
        statusCode: 200,
        body: {
          status: 'success',
          data: {
            subtotal: numericSubtotal,
            discount_amount: result.discountAmount,
            final_total: result.finalTotal,
            promo_code: promoCode,
          },
          message: 'Kode promo berhasil diterapkan!',
        },
      };
    } catch (error: unknown) {
      return {
        statusCode: 400,
        body: {
          status: 'error',
          message: extractVoucherErrorMessage(error, 'Voucher tidak valid.'),
        },
      };
    }
  }
}
