import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Not, Raw, Repository } from 'typeorm';
import { EmailService } from 'src/common/email/email.service';
import { assertStrongPassword } from 'src/common/utils/password.util';
import {
  isUsernameUniqueViolation,
  normalizeUsername,
  USERNAME_TAKEN_MESSAGE,
} from 'src/common/utils/username.util';
import { User } from 'src/entities/user.entity';
import { CreateUserDto } from '../dto/create-user.dto';
import { UpdatePasswordDto } from '../dto/update-password.dto';
import { UpdateProfileDto } from '../dto/update-profile.dto';
import { UpdateUserDto } from '../dto/update-user.dto';
import {
  clampUserFilterPagination,
  coerceBooleanFlag,
  UserFilterQueryInput,
} from '../mappers/user.mapper';
import {
  EMAIL_CHANGE_TOKEN_TTL_MS,
  UserVerificationService,
} from './user-verification.service';

export interface UploadedProfileOptions {
  hasUploadedFile?: boolean;
  uploadedProfileUrl?: string;
}

@Injectable()
export class UserAccountService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly emailService: EmailService,
    private readonly verificationService: UserVerificationService,
  ) {}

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

  async create(
    createUserDto: CreateUserDto,
    uploadedProfileUrl?: string,
  ): Promise<User> {
    let isPersisted = false;

    try {
      createUserDto.confirm_password =
        createUserDto.confirm_password || createUserDto.password;
      if (uploadedProfileUrl) {
        createUserDto.profile = uploadedProfileUrl;
      }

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
        isPersisted = true;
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

      await this.verificationService.sendAdminVerificationEmailToUser(
        savedUser,
        createUserDto.password,
      );

      return savedUser;
    } catch (error: unknown) {
      if (uploadedProfileUrl && !isPersisted) {
        await this.deleteFile(uploadedProfileUrl);
      }
      throw error;
    }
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
    status?: string;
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

    if (params.status) {
      if (params.status === 'true') {
        query.andWhere('user.isVerified = :status', { status: true });
      } else if (params.status === 'false') {
        query.andWhere('user.isVerified = :status', { status: false });
      }
    }

    query.skip((page - 1) * limit).take(limit);

    const [data, total] = await query.getManyAndCount();
    return { data, total, page, limit };
  }

  async filterAdminUsers(query: UserFilterQueryInput) {
    const { search, role, status, currentPage, itemsPerPage } =
      clampUserFilterPagination(query, 5);

    const result = await this.findAllPaginated({
      search,
      role,
      status,
      page: currentPage,
      limit: itemsPerPage,
    });

    return {
      data: result.data,
      totalItems: result.total,
      totalPages: Math.ceil(result.total / itemsPerPage),
      currentPage,
    };
  }

  async findAll() {
    return await this.userRepository.find({
      where: { email: Not('super@gmail.com') },
    });
  }

  async findOne(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: ['biodata'],
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return await this.verificationService.clearStalePendingEmailIfNeeded(user);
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
        const staleCutoff =
          this.verificationService.getPendingEmailStaleCutoff();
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

  async updateOwnAccount(
    actorUserId: string,
    targetUserId: string,
    updateUserDto: UpdateUserDto,
  ) {
    if (actorUserId != targetUserId) {
      throw new ForbiddenException('Failed to update user');
    }

    // Status verifikasi hanya boleh diubah Super Admin lewat
    // PATCH /users/super_admin/:userId — bukan dari update profil sendiri.
    const sanitizedDto: UpdateUserDto = { ...updateUserDto };
    delete sanitizedDto.isVerified;

    return await this.updateSelfAccount(targetUserId, sanitizedDto);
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

  async updateByAdmin(
    userId: string,
    updateUserDto: UpdateUserDto,
    options?: UploadedProfileOptions,
  ) {
    const newUploadedUrl = options?.hasUploadedFile
      ? options.uploadedProfileUrl
      : undefined;
    let isPersisted = false;

    try {
      const user = await this.findOne(userId);
      const oldProfile = options?.hasUploadedFile
        ? (user.profile ?? null)
        : null;

      if (options?.hasUploadedFile) {
        updateUserDto.profile = newUploadedUrl;
      }

      // Form Edit User multipart mengirim 'true' | 'false' sebagai string.
      // Belum ada global ValidationPipe, jadi coerce manual sebelum disimpan
      // (string 'false' bersifat truthy di JS).
      if (updateUserDto.isVerified !== undefined) {
        updateUserDto.isVerified = coerceBooleanFlag(updateUserDto.isVerified);
      }

      const updated = await this.update(userId, updateUserDto);
      isPersisted = true;

      if (oldProfile && oldProfile !== newUploadedUrl) {
        await this.deleteFile(oldProfile);
      }

      return updated;
    } catch (error: unknown) {
      if (newUploadedUrl && !isPersisted) {
        await this.deleteFile(newUploadedUrl);
      }
      throw error;
    }
  }

  async updatePassword(id: string, updatePasswordDto: UpdatePasswordDto) {
    if (updatePasswordDto.newPassword !== updatePasswordDto.confirmPassword) {
      throw new BadRequestException('confirm password wrong');
    }

    assertStrongPassword(updatePasswordDto.newPassword);

    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.password) {
      const currentPassword = updatePasswordDto.currentPassword ?? '';
      if (!currentPassword) {
        throw new BadRequestException('Current password is required');
      }
      const isMatch = await bcrypt.compare(currentPassword, user.password);
      if (!isMatch) {
        throw new BadRequestException('Old password is incorrect');
      }
    }

    const hashedPassword = await bcrypt.hash(updatePasswordDto.newPassword, 10);
    user.password = hashedPassword;
    user.resetPasswordToken = null;

    await this.userRepository.save(user);

    return { message: 'Password berhasil diubah' };
  }

  async updateOwnPassword(
    actorUserId: string,
    targetUserId: string,
    updatePasswordDto: UpdatePasswordDto,
  ) {
    if (actorUserId != targetUserId) {
      throw new ForbiddenException(
        'You can only change the password of your own account.',
      );
    }

    return await this.updatePassword(targetUserId, updatePasswordDto);
  }

  async updateProfile(userId: string, updateProfileDto: UpdateProfileDto) {
    const user = await this.findOne(userId);
    Object.assign(user, updateProfileDto);
    return await this.userRepository.save(user);
  }

  async updateOwnProfilePhoto(
    actorUserId: string,
    targetUserId: string,
    updateProfileDto: UpdateProfileDto,
    options?: UploadedProfileOptions,
  ) {
    const normalizedTargetId = String(targetUserId);
    const newUploadedUrl = options?.hasUploadedFile
      ? options.uploadedProfileUrl
      : undefined;
    let isPersisted = false;

    try {
      if (actorUserId !== normalizedTargetId) {
        throw new ForbiddenException('update profile failed');
      }

      const user = await this.findOne(normalizedTargetId);
      const oldProfile = options?.hasUploadedFile
        ? (user.profile ?? null)
        : null;

      if (newUploadedUrl) {
        updateProfileDto.profile = newUploadedUrl;
      }

      const updated = await this.updateProfile(
        normalizedTargetId,
        updateProfileDto,
      );
      isPersisted = true;

      if (oldProfile && oldProfile !== newUploadedUrl) {
        await this.deleteFile(oldProfile);
      }

      return updated;
    } catch (error: unknown) {
      if (newUploadedUrl && !isPersisted) {
        await this.deleteFile(newUploadedUrl);
      }
      throw error;
    }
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

  async removeWithAssets(id: string) {
    const user = await this.findOne(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const previousProfile = user.profile;
    const removed = await this.userRepository.remove(user);
    if (previousProfile) {
      await this.deleteFile(previousProfile);
    }
    return removed;
  }
}
