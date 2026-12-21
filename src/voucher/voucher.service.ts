import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, In, Repository } from 'typeorm';
import { Voucher } from 'src/entities/voucher.entity';
import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { Payment } from 'src/entities/payment.entity';

import { CreateVoucherDto } from './dto/create-voucher.dto';
import { UpdateVoucherDto } from './dto/update-voucher.dto';

function parseBool(val: unknown): boolean {
  let v = val;
  if (Array.isArray(v)) v = v[v.length - 1];
  if (typeof v === 'string') return v === 'true';
  return !!v;
}

function parseFloat(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return isNaN(n) ? null : n;
}

function parseQuota(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const raw = typeof val === 'string' ? val.trim() : val;
  if (raw === '') return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new BadRequestException(
      'Voucher quota must be a whole number greater than or equal to 1.',
    );
  }
  return n;
}

export interface VoucherUsageStats {
  used: number;
  approved: number;
  pending: number;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseIds(val: unknown): string[] {
  if (val === undefined || val === null) return [];
  const arr = Array.isArray(val) ? val : [val];
  return arr
    .map((item) => String(item).trim())
    .filter((s: string) => s.length > 0 && UUID_REGEX.test(s));
}

@Injectable()
export class VoucherService {
  constructor(
    @InjectRepository(Voucher)
    private readonly voucherRepository: Repository<Voucher>,

    // Dipakai untuk mencari Course berdasarkan array courseIds
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
  ) {}

  // Cari voucher berdasarkan kode, tanpa membedakan besar/kecil huruf.
  // Redemption memakai ILike, jadi "DISKON50" dan "diskon50" harus dianggap
  // kode yang sama agar tidak ada dua voucher yang bentrok saat dipakai.
  async findByCode(code: string): Promise<Voucher | null> {
    const normalized = (code ?? '').trim();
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

  // Buat voucher baru + assign daftar program
  async create(dto: CreateVoucherDto): Promise<Voucher> {
    if (!(await this.isCodeAvailable(dto.code_voucher))) {
      throw new ConflictException('Voucher code is already in use.');
    }

    const voucher = this.voucherRepository.create({
      code_voucher: dto.code_voucher,
      type: dto.type,
      percent: dto.type === 'discount' ? parseFloat(dto.percent) : null,
      quota: parseQuota(dto.quota),
      active: parseBool(dto.active),
    });

    // Jika ada courseIds, cari Course-nya lalu assign ke relasi
    const ids = parseIds(dto.courseIds);
    if (ids.length > 0) {
      voucher.courses = await this.courseRepository.findBy({
        id: In(ids),
      });
    } else {
      voucher.courses = [];
    }

    // Jika ada allowed_user_ids, cari User-nya lalu assign ke relasi many-to-many
    const userIds = parseIds(dto.allowed_user_ids);
    if (userIds.length > 0) {
      voucher.allowed_users = await this.userRepository.findBy({
        id: In(userIds),
      });
    } else {
      voucher.allowed_users = [];
    }

    return this.voucherRepository.save(voucher);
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
    const validIds = ids.filter(
      (id) => typeof id === 'string' && UUID_REGEX.test(id),
    );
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

  // Update voucher + sinkronisasi daftar program & user
  async update(id: string, dto: UpdateVoucherDto): Promise<Voucher> {
    const voucher = await this.findOne(id);

    // Update field scalar
    if (dto.code_voucher !== undefined) {
      if (!(await this.isCodeAvailable(dto.code_voucher, id))) {
        throw new ConflictException('Voucher code is already in use.');
      }
      voucher.code_voucher = dto.code_voucher;
    }
    if (dto.type !== undefined) voucher.type = dto.type;
    if (dto.quota !== undefined) voucher.quota = parseQuota(dto.quota);
    if (dto.active !== undefined) voucher.active = parseBool(dto.active);

    // percent hanya disimpan jika type = 'discount'
    if (dto.type === 'discount') {
      voucher.percent = parseFloat(dto.percent) ?? voucher.percent;
    } else if (dto.type === 'free') {
      voucher.percent = null;
    }

    // Sinkronisasi relasi many-to-many courses
    if (dto.courseIds !== undefined) {
      const ids = parseIds(dto.courseIds);
      voucher.courses =
        ids.length > 0
          ? await this.courseRepository.findBy({ id: In(ids) })
          : [];
    }

    // Sinkronisasi relasi many-to-many allowed_users
    if (dto.allowed_user_ids !== undefined) {
      const userIds = parseIds(dto.allowed_user_ids);
      voucher.allowed_users =
        userIds.length > 0
          ? await this.userRepository.findBy({ id: In(userIds) })
          : [];
    }

    return this.voucherRepository.save(voucher);
  }

  // Hapus voucher (relasi di voucher_programs ikut terhapus via CASCADE)
  async remove(id: string): Promise<void> {
    const voucher = await this.findOne(id);
    await this.voucherRepository.remove(voucher);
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
          .map((c) => (c ?? '').trim().toLowerCase())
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
    const normalized = (code ?? '').trim().toLowerCase();
    if (!normalized) return { used: 0, approved: 0, pending: 0 };
    const map = await this.getUsageCountsMap([normalized]);
    return map.get(normalized) ?? { used: 0, approved: 0, pending: 0 };
  }

  // Hitung penggunaan voucher hanya dari payment yang sudah berhasil (approved)
  async countUsedByCode(code: string): Promise<number> {
    const normalized = (code ?? '').trim().toLowerCase();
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

  // Validasi voucher untuk frontend
  async validateVoucher(
    code: string,
    courseId: string,
    subtotal: number,
    userId?: string,
  ): Promise<{ discountAmount: number; finalTotal: number; voucher: Voucher }> {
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
      // 1. Pengecekan Targeted Voucher (Hanya user tertentu yang boleh pakai)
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

      // 2. Pengecekan Kuota 1x Pakai per User (Menggunakan query langsung ke tabel Payment)
      // Karena kita menghapus PromoUsageLog, pengecekan ini idealnya dilakukan di PaymentService,
      // atau dengan menginjeksi DataSource/PaymentRepository ke sini.
    }

    let discountAmount = 0;
    if (voucher.type === 'free') {
      discountAmount = subtotal;
    } else if (voucher.type === 'discount' && voucher.percent) {
      discountAmount = subtotal * (voucher.percent / 100);
    }

    if (discountAmount <= 0) {
      throw new Error(
        'Voucher ini tidak memberikan potongan harga. Silakan periksa konfigurasi persentase diskon di menu admin.',
      );
    }

    // Ensure discount does not exceed subtotal
    if (discountAmount > subtotal) {
      discountAmount = subtotal;
    }

    const finalTotal = Math.max(0, subtotal - discountAmount);

    return {
      discountAmount,
      finalTotal,
      voucher,
    };
  }
}
