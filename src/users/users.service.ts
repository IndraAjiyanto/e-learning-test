import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from 'src/entities/user.entity';
import { Not, Raw, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { UpdatePasswordDto } from './dto/update-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { Portofolios } from 'src/entities/portofolios.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Certificates } from 'src/entities/certificate.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { CourseTypeEnum } from 'src/entities/types/course-type-enum';
import { EmailService } from 'src/common/email/email.service';
import * as fs from 'fs/promises';
import { assertStrongPassword } from 'src/common/utils/password.util';
import * as path from 'path';
import {
  isUsernameUniqueViolation,
  normalizeUsername,
  USERNAME_TAKEN_MESSAGE,
} from 'src/common/utils/username.util';

const EMAIL_CHANGE_TOKEN_TTL_MS = 15 * 60 * 1000;
const PENDING_EMAIL_RETENTION_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Portofolios)
    private readonly portfolioRepository: Repository<Portofolios>,

    @InjectRepository(Logbook)
    private readonly logbookRepository: Repository<Logbook>,

    @InjectRepository(Certificates)
    private readonly certificateRepository: Repository<Certificates>,

    @InjectRepository(CourseType)
    private readonly courseTypeRepository: Repository<CourseType>,

    private readonly emailService: EmailService,
  ) {}

  private async generateVerificationToken(user: User): Promise<string> {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');

    user.verificationToken = hashedToken;
    user.verificationTokenExpires = new Date(Date.now() + 120000);

    await this.userRepository.save(user);
    return rawToken;
  }

  async sendVerificationEmailToUser(user: User): Promise<User> {
    const rawToken = await this.generateVerificationToken(user);

    try {
      await this.emailService.sendVerificationEmail(
        user.email,
        rawToken,
        user.username,
      );
    } catch (error) {
      console.error('Failed to send verification email:', error);

      user.verificationToken = null;
      user.verificationTokenExpires = null;

      await this.userRepository.save(user);

      throw new BadRequestException(
        'Failed to send verification email. Please try again.',
      );
    }

    return user;
  }
  async sendAdminVerificationEmailToUser(
    user: User,
    rawPassword?: string,
  ): Promise<User> {
    const rawToken = await this.generateVerificationToken(user);

    try {
      await this.emailService.sendAdminVerificationEmail(
        user.email,
        rawToken,
        user.username,
        rawPassword,
      );
    } catch (error) {
      console.error('Failed to send admin verification email:', error);

      user.verificationToken = null;
      user.verificationTokenExpires = null;

      await this.userRepository.save(user);

      throw new BadRequestException(
        'Failed to send verification email. Please try again.',
      );
    }

    return user;
  }

  async assertUsernameAvailable(
    username: string,
    excludeUserId?: string,
  ): Promise<void> {
    const existingUser = await this.userRepository.findOne({
      where: {
        username: Raw(
          (columnAlias) => `LOWER(TRIM(${columnAlias})) = LOWER(:username)`,
          { username },
        ),
        ...(excludeUserId ? { id: Not(excludeUserId) } : {}),
      },
    });

    if (existingUser) {
      throw new BadRequestException(USERNAME_TAKEN_MESSAGE);
    }
  }

  async create(createUserDto: CreateUserDto) {
    createUserDto.username = normalizeUsername(createUserDto.username);

    const cekEmail = await this.userRepository.findOne({
      where: { email: createUserDto.email },
    });
    if (cekEmail) {
      throw new BadRequestException(
        'Email sudah terdaftar. Silakan gunakan alamat email lain.',
      );
    }
    await this.assertUsernameAvailable(createUserDto.username);

    const user = this.userRepository.create({
      ...createUserDto,
      isVerified: false,
      resetPasswordToken: 'MUST_CHANGE_PASSWORD',
    });

    let savedUser: User;
    try {
      savedUser = await this.userRepository.save(user);
    } catch (error: unknown) {
      const err = error as { code?: string; message?: string };
      if (isUsernameUniqueViolation(error)) {
        throw new BadRequestException(USERNAME_TAKEN_MESSAGE);
      }
      if (
        err?.code === '23505' ||
        err?.message?.includes('duplicate key') ||
        err?.message?.includes('unique constraint')
      ) {
        throw new BadRequestException(
          'Email sudah terdaftar. Silakan gunakan alamat email lain.',
        );
      }
      throw error;
    }

    await this.sendAdminVerificationEmailToUser(
      savedUser,
      createUserDto.password,
    );

    return savedUser;
  }

  async findByEmail(email: string): Promise<User | null> {
    return await this.userRepository.findOne({
      where: { email },
      relations: {
        userCourses: {
          course: true,
        },
        absent: true,
      },
    });
  }

  async findAllPaginated(params: {
    search?: string;
    role?: string;
    status?:string;
    page: number;
    limit: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 10));

    const query = this.userRepository
      .createQueryBuilder('user')
      .select([
        'user.id',
        'user.username',
        'user.email',
        'user.profile',
        'user.role',
        'user.isVerified',
        'user.createdAt',
      ])
      .orderBy('user.createdAt', 'DESC');

    if (params.search) {
      query.andWhere(
        '(user.username ILIKE :search OR user.email ILIKE :search OR CAST(user.role AS text) ILIKE :search)',
        { search: `%${params.search}%` },
      );
    }

    if (params.role) {
      query.andWhere('user.role = :role', { role: params.role });
    }

    if(params.status){

      if(params.status === 'true'){
        query.andWhere('user.isVerified = :status', { status: true });
      }else if(params.status === 'false'){
        query.andWhere('user.isVerified = :status', { status: false });
      }
    }

    query.skip((page - 1) * limit).take(limit);

    const [data, total] = await query.getManyAndCount();
    return { data, total, page, limit };
  }

  async findWithCourses(userId: string): Promise<User | null> {
    return await this.userRepository.findOne({
      where: { id: userId },
      relations: {
        userCourses: {
          course: {
            category: true,
            courseType: true,
            weeks: true,
          },
        },
      },
    });
  }

  async findPortfolio(userId: string) {
    return await this.portfolioRepository.find({
      where: { user: { id: userId } },
      relations: [
        'course',
        'course.courseType',
        'course.category',
        'course.technologies',
      ],
      select: {
        id: true,
        title: true,
        description: true,
        link: true,
        image: true,
        createdAt: true,
        course: {
          id: true,
          name: true,
          programType: true,
          courseType: {
            id: true,
            nameClassesType: true,
            type: true,
          },
          category: {
            id: true,
            name: true,
          },
          technologies: {
            id: true,
            name: true,
            svg: true,
            imgUrl: true,
          },
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  async findPortfolioTypeOptions(): Promise<CourseTypeEnum[]> {
    const courseTypes = await this.courseTypeRepository.find({
      select: { type: true },
    });

    return [
      ...new Set(
        courseTypes
          .map(({ type }) => type)
          .filter((type): type is CourseTypeEnum => Boolean(type)),
      ),
    ];
  }

  async findCertificateCourseIds(userId: string): Promise<string[]> {
    const raw = await this.certificateRepository
      .createQueryBuilder('c')
      .select('c.courseId', 'courseId')
      .where('c.userId = :userId', { userId })
      .getRawMany<{ courseId: string | null }>();
    return raw
      .map((r) => r.courseId)
      .filter((courseId): courseId is string => Boolean(courseId));
  }

  async findCompletedCoursesByUser(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: [
        'userCourses',
        'userCourses.course',
        'userCourses.course.category',
      ],
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const completedCourses = user.userCourses.filter(
      (uc) =>
        uc.progress === true && uc.course && uc.course.process === 'approved',
    );
    return { userCourses: completedCourses };
  }

  async findAllLogbooks(userId: string) {
    return await this.logbookRepository.find({
      where: { user: { id: userId } },
      relations: ['session', 'session.weeks', 'session.weeks.course'],
      select: {
        id: true,
        activity: true,
        activityDetails: true,
        obstacles: true,
        documentation: true,
        process: true,
        createdAt: true,
        session: {
          id: true,
          weeks: {
            id: true,
            course: {
              id: true,
              name: true,
            },
          },
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  async findAll() {
    return await this.userRepository.find({
      where: { email: Not('super@gmail.com') },
    });
  }

  /**
   * Statistik untuk tab Dashboard student.
   *
   * Dulu dihitung inline di GET /users/profile saja, sehingga dua rute lain yang
   * merender shell yang sama (GET /program/myProgram/:id dan GET /quiz/start/:id)
   * menampilkan angka nol begitu user menekan Dashboard di sidebar. Sekarang satu
   * tempat, dipakai ketiganya.
   *
   * certificatesCount dihitung dari tabel certificates, bukan lagi disamakan
   * dengan jumlah course yang selesai. Sertifikat baru ada setelah student
   * benar-benar mengunduhnya, jadi angka lama bisa lebih besar dari kenyataan.
   */
  async getDashboardData(userId: string) {
    const userWithCourses = await this.userRepository.findOne({
      where: { id: userId },
      relations: [
        'userCourses',
        'userCourses.course',
        'userCourses.course.category',
        // Baris Continue Learning pada frame dashboard memakai dua keterangan
        // di bawah judul; yang kedua diambil dari tipe kelas.
        'userCourses.course.courseType',
      ],
    });

    const userCourses = userWithCourses?.userCourses ?? [];
    const ongoingCourses = userCourses
      .filter((uc) => !uc.progress)
      .map((userCourse, index) => ({ userCourse, index }))
      .sort((a, b) => {
        const aEnrolledAt = a.userCourse.enrolledAt?.getTime() ?? -Infinity;
        const bEnrolledAt = b.userCourse.enrolledAt?.getTime() ?? -Infinity;
        return bEnrolledAt - aEnrolledAt || a.index - b.index;
      })
      .map(({ userCourse }) => userCourse);
    const completedCourses = userCourses.filter((uc) => uc.progress);

    const certificatesCount = await this.certificateRepository.count({
      where: { user: { id: userId } },
    });

    // Persentase kemajuan dihitung di sini, bukan di template. Handlebars hanya
    // punya divide/multiply, jadi merakitnya di view berarti tiga helper
    // bersarang untuk satu angka - dan pembagian nol harus dijaga dua kali.
    const totalCourses = userCourses.length;
    const completionPercent = totalCourses
      ? Math.round((completedCourses.length / totalCourses) * 100)
      : 0;

    // Komposisi program yang diikuti, dikelompokkan per tipe kelas.
    //
    // Idenya dari donat "Komposisi Pembelian" di dasbor bisa.ai. Sumbernya
    // sengaja BUKAN transaksi: tabel pembayaran tidak ikut dimuat di rute ini,
    // dan program gratis tidak punya baris transaksi sama sekali - komposisinya
    // akan bohong untuk sebagian student. Tipe kelas ada pada setiap program
    // yang benar-benar diikuti, jadi angkanya selalu berasal dari kenyataan.
    const compositionCounts = new Map<string, number>();
    for (const uc of userCourses) {
      const label =
        uc.course?.courseType?.nameClassesType?.trim() ||
        uc.course?.category?.name?.trim() ||
        'Uncategorised';
      compositionCounts.set(label, (compositionCounts.get(label) ?? 0) + 1);
    }
    const programComposition = [...compositionCounts.entries()]
      .map(([label, count]) => ({
        label,
        count,
        percent: totalCourses ? Math.round((count / totalCourses) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    return {
      ongoingCourses,
      programComposition,
      dashboardStats: {
        ongoingCount: ongoingCourses.length,
        completedCount: completedCourses.length,
        totalCount: totalCourses,
        completionPercent,
        certificatesCount,
      },
    };
  }

  private getPendingEmailStaleCutoff(now = Date.now()): Date {
    return new Date(
      now - PENDING_EMAIL_RETENTION_MS + EMAIL_CHANGE_TOKEN_TTL_MS,
    );
  }

  private isPendingEmailStale(user: User, now = Date.now()): boolean {
    if (!user.pendingEmail || !user.pendingEmailExpires) {
      return false;
    }
    const expiresAt = new Date(user.pendingEmailExpires).getTime();
    if (Number.isNaN(expiresAt)) {
      return false;
    }
    const requestedAt = expiresAt - EMAIL_CHANGE_TOKEN_TTL_MS;
    return now - requestedAt >= PENDING_EMAIL_RETENTION_MS;
  }

  async cleanupExpiredPendingEmails(): Promise<void> {
    const staleCutoff = this.getPendingEmailStaleCutoff();
    await this.userRepository
      .createQueryBuilder()
      .update(User)
      .set({
        pendingEmail: null,
        pendingEmailToken: null,
        pendingEmailExpires: null,
      })
      .where('pendingEmail IS NOT NULL')
      .andWhere('pendingEmailExpires IS NOT NULL')
      .andWhere('pendingEmailExpires <= :staleCutoff', { staleCutoff })
      .execute();
  }

  async findOne(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: ['biodata'],
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (this.isPendingEmailStale(user)) {
      user.pendingEmail = null;
      user.pendingEmailToken = null;
      user.pendingEmailExpires = null;
      await this.userRepository.update(user.id, {
        pendingEmail: null,
        pendingEmailToken: null,
        pendingEmailExpires: null,
      });
    }
    return user;
  }

  async updateSelfAccount(userId: string, updateUserDto: UpdateUserDto) {
    const user = await this.findOne(userId);
    const {
      email: requestedEmail,
      username: requestedUsername,
      isVerified: _ignoredVerified,
      ...rest
    } = updateUserDto;

    if (requestedUsername !== undefined) {
      const normalizedUsername = normalizeUsername(requestedUsername);
      await this.assertUsernameAvailable(normalizedUsername, userId);
      user.username = normalizedUsername;
    }

    Object.assign(user, rest);

    if (requestedEmail !== undefined) {
      const nextEmail = requestedEmail.trim().toLowerCase();
      if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
        throw new BadRequestException('Please enter a valid email address.');
      }

      if (nextEmail !== user.email.trim().toLowerCase()) {
        const staleCutoff = this.getPendingEmailStaleCutoff();
        const conflictingUser = await this.userRepository
          .createQueryBuilder('user')
          .where('user.id != :userId', { userId })
          .andWhere(
            '(LOWER(TRIM(user.email)) = :nextEmail OR (LOWER(TRIM(user.pendingEmail)) = :nextEmail AND (user.pendingEmailExpires IS NULL OR user.pendingEmailExpires > :staleCutoff)))',
            { nextEmail, staleCutoff },
          )
          .getOne();

        if (conflictingUser) {
          throw new BadRequestException(
            'Email is already registered or pending verification by another account.',
          );
        }

        const rawToken = crypto.randomBytes(32).toString('hex');
        const hashedToken = crypto
          .createHash('sha256')
          .update(rawToken)
          .digest('hex');

        user.pendingEmail = nextEmail;
        user.pendingEmailToken = hashedToken;
        user.pendingEmailExpires = new Date(
          Date.now() + EMAIL_CHANGE_TOKEN_TTL_MS,
        );

        let savedUser: User;
        try {
          savedUser = await this.userRepository.save(user);
        } catch (error: unknown) {
          if (isUsernameUniqueViolation(error)) {
            throw new BadRequestException(USERNAME_TAKEN_MESSAGE);
          }
          throw error;
        }

        try {
          await this.emailService.sendEmailChangeVerification(
            nextEmail,
            rawToken,
            savedUser.username,
          );
        } catch {
          savedUser.pendingEmail = null;
          savedUser.pendingEmailToken = null;
          savedUser.pendingEmailExpires = null;
          await this.userRepository.save(savedUser);
          throw new BadRequestException(
            'Failed to send verification email to your new email address. Please try again.',
          );
        }

        return {
          user: savedUser,
          emailVerificationSent: true,
          pendingEmail: nextEmail,
        };
      }
    }

    try {
      const savedUser = await this.userRepository.save(user);
      return {
        user: savedUser,
        emailVerificationSent: false,
        pendingEmail: savedUser.pendingEmail,
      };
    } catch (error: unknown) {
      if (isUsernameUniqueViolation(error)) {
        throw new BadRequestException(USERNAME_TAKEN_MESSAGE);
      }
      throw error;
    }
  }

  async verifyEmailChange(token: string): Promise<User> {
    if (!token) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const user = await this.userRepository
      .createQueryBuilder('user')
      .where('user.pendingEmailToken = :hashedToken', { hashedToken })
      .andWhere('user.pendingEmailExpires > :now', { now: new Date() })
      .getOne();

    if (!user || !user.pendingEmail) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    const nextEmail = user.pendingEmail.trim().toLowerCase();
    const conflictingUser = await this.userRepository
      .createQueryBuilder('user')
      .where('user.id != :userId', { userId: user.id })
      .andWhere('LOWER(TRIM(user.email)) = :nextEmail', { nextEmail })
      .getOne();

    if (conflictingUser) {
      throw new BadRequestException(
        'This email address is already used by another account.',
      );
    }

    if (user.googleId && nextEmail !== user.email.trim().toLowerCase()) {
      user.googleId = null;
    }

    user.email = nextEmail;
    user.isVerified = true;
    user.pendingEmail = null;
    user.pendingEmailToken = null;
    user.pendingEmailExpires = null;

    return await this.userRepository.save(user);
  }

  async update(userId: string, updateUserDto: UpdateUserDto) {
    if (updateUserDto.username !== undefined) {
      updateUserDto.username = normalizeUsername(updateUserDto.username);
    }

    const user = await this.findOne(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (updateUserDto.username !== undefined) {
      await this.assertUsernameAvailable(updateUserDto.username, userId);
    }
    Object.assign(user, updateUserDto);
    try {
      return await this.userRepository.save(user);
    } catch (error: unknown) {
      if (isUsernameUniqueViolation(error)) {
        throw new BadRequestException(USERNAME_TAKEN_MESSAGE);
      }
      throw error;
    }
  }

  async updatePassword(id: string, updatePaaswordDto: UpdatePasswordDto) {
    if (updatePaaswordDto.newPassword !== updatePaaswordDto.confirmPassword) {
      throw new BadRequestException('confirm password wrong');
    }

    // Aturan yang sama dengan pendaftaran (auth.service) dan lupa-password
    // (resetPassword di berkas ini). Sebelumnya rute ini satu-satunya yang
    // memakai aturannya sendiri - cukup 6 karakter, tanpa syarat lain - jadi
    // mengganti password justru bisa MELEMAHKAN akun yang password awalnya
    // sudah dipaksa kuat saat mendaftar.
    assertStrongPassword(updatePaaswordDto.newPassword);

    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.password) {
      const currentPassword = updatePaaswordDto.currentPassword ?? '';
      if (!currentPassword) {
        throw new BadRequestException('Current password is required');
      }
      const isMatch = await bcrypt.compare(currentPassword, user.password);
      if (!isMatch) {
        throw new BadRequestException('Old password is incorrect');
      }
    }

    const hashedPassword = await bcrypt.hash(updatePaaswordDto.newPassword, 10);
    user.password = hashedPassword;
    user.resetPasswordToken = null;

    await this.userRepository.save(user);

    return { message: 'Password berhasil diubah' };
  }

  async updateProfile(userId: string, updateProfileDto: UpdateProfileDto) {
    const user = await this.findOne(userId);
    Object.assign(user, updateProfileDto);
    return await this.userRepository.save(user);
  }

  async deleteFile(url: string) {
    if (!url) return;

    try {
      const filePath = path.join(process.cwd(), 'public', url);

      await fs.unlink(filePath);
    } catch {
      // ignore if file doesn't exist
    }
  }

  async remove(id: string) {
    const user = await this.findOne(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return await this.userRepository.remove(user);
  }

  // ============================================
  // FORGOT PASSWORD & RESET PASSWORD
  // ============================================

  async forgotPassword(forgotPasswordDto: ForgotPasswordDto) {
    const email = forgotPasswordDto.email.trim();

    const user = await this.userRepository.findOne({ where: { email } });

    if (!user) {
      throw new NotFoundException('Your email is not registered');
    }

    if (
      user.resetPasswordToken &&
      user.resetPasswordExpires &&
      user.resetPasswordExpires > new Date()
    ) {
      throw new BadRequestException(
        'Verification email already sent. Please check your inbox or wait until token expires.',
      );
    }

    const resetToken = crypto.randomBytes(32).toString('hex');

    const hashedToken = crypto
      .createHash('sha256')
      .update(resetToken)
      .digest('hex');

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpires = new Date(Date.now() + 120000);

    const newUser = await this.userRepository.save(user);

    try {
      await this.emailService.sendPasswordResetEmail(
        user.email,
        resetToken,
        user.username,
      );
    } catch {
      user.resetPasswordToken = null;
      user.resetPasswordExpires = null;
      await this.userRepository.save(user);
      throw new BadRequestException(
        'Failed to send reset email. Please try again later.',
      );
    }

    return newUser.resetPasswordToken;
  }

  async resetPassword(resetPasswordDto: ResetPasswordDto) {
    const { token, password, confirmPassword } = resetPasswordDto;

    assertStrongPassword(password);

    if (password !== confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const user = await this.userRepository
      .createQueryBuilder('user')
      .where('user.resetPasswordToken = :hashedToken', { hashedToken })
      .andWhere('user.resetPasswordExpires > :now', { now: new Date() })
      .getOne();

    if (!user) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    user.password = password;
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;

    await this.userRepository.save(user);

    return {
      message:
        'Password has been reset successfully. You can now login with your new password.',
    };
  }

  async tokenPasswordExpired(token: string) {
    const user = await this.userRepository.findOne({
      where: { resetPasswordToken: token },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (!user.isVerified) {
      throw new BadRequestException('User not verified');
    }
    if (
      user.resetPasswordToken &&
      user.resetPasswordExpires &&
      user.resetPasswordExpires > new Date()
    ) {
      const remainingMs = user.resetPasswordExpires.getTime() - Date.now();
      return remainingMs;
    }
  }

  async verifyEmail(token: string) {
    if (!token) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const user = await this.userRepository
      .createQueryBuilder('user')
      .where('user.verificationToken = :hashedToken', { hashedToken })
      .andWhere('user.verificationTokenExpires > :now', { now: new Date() })
      .getOne();

    if (!user) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    user.isVerified = true;
    user.verificationToken = null;
    user.verificationTokenExpires = null;

    await this.userRepository.save(user);

    return user;
  }

  async sendVerificationEmail(token: string) {
    if (!token) {
      throw new NotFoundException('User not found');
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    let user = await this.userRepository.findOne({
      where: { verificationToken: hashedToken },
    });
    if (!user) {
      user = await this.userRepository.findOne({
        where: { verificationToken: token },
      });
    }
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (
      user.verificationToken &&
      user.verificationTokenExpires &&
      user.verificationTokenExpires > new Date()
    ) {
      throw new BadRequestException(
        'Verification email already sent. Please check your inbox or wait until token expires.',
      );
    }

    return await this.sendVerificationEmailToUser(user);
  }

  async resendVerificationByAdmin(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.isVerified) {
      throw new BadRequestException('User is already verified');
    }

    return await this.sendVerificationEmailToUser(user);
  }

  async resendVerificationByUser(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.isVerified) {
      throw new BadRequestException('Email is already verified');
    }

    return await this.sendVerificationEmailToUser(user);
  }

  async findUserByTokenPassword(token: string) {
    const user = await this.userRepository.findOne({
      where: { resetPasswordToken: token },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async tokenExpired(token: string) {
    if (!token) {
      throw new NotFoundException('User not found');
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    let user = await this.userRepository.findOne({
      where: { verificationToken: hashedToken },
    });
    if (!user) {
      user = await this.userRepository.findOne({
        where: { verificationToken: token },
      });
    }

    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.isVerified) {
      throw new BadRequestException('User already verified');
    }
    if (
      user.verificationToken &&
      user.verificationTokenExpires &&
      user.verificationTokenExpires > new Date()
    ) {
      return user.verificationTokenExpires.getTime() - Date.now();
    }
    return 0;
  }

  async findUserByToken(token: string) {
    if (!token) {
      throw new NotFoundException('User not found');
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    let user = await this.userRepository.findOne({
      where: { verificationToken: hashedToken },
    });
    if (!user) {
      user = await this.userRepository.findOne({
        where: { verificationToken: token },
      });
    }
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async findUserByEmail(email: string) {
    const user = await this.userRepository.findOne({ where: { email } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async validateResetToken(token: string) {
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const user = await this.userRepository
      .createQueryBuilder('user')
      .where('user.resetPasswordToken = :hashedToken', { hashedToken })
      .andWhere('user.resetPasswordExpires > :now', { now: new Date() })
      .getOne();
    if (!user) {
      throw new BadRequestException('Invalid or expired reset token');
    }
    return user;
  }
}
