import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as crypto from 'crypto';
import { Repository } from 'typeorm';
import { EmailService } from 'src/common/email/email.service';
import { assertStrongPassword } from 'src/common/utils/password.util';
import { User } from 'src/entities/user.entity';
import { ForgotPasswordDto } from '../dto/forgot-password.dto';
import { ResetPasswordDto } from '../dto/reset-password.dto';
import { extractUserErrorMessage } from '../mappers/user.mapper';

export const EMAIL_CHANGE_TOKEN_TTL_MS = 15 * 60 * 1000;
export const PENDING_EMAIL_RETENTION_MS = 24 * 60 * 60 * 1000;

export type ForgotPasswordPageResolution =
  | { action: 'render'; data?: { remainingMs: number } }
  | { action: 'unverified_redirect'; redirectUrl: string }
  | { action: 'expired_redirect'; redirectUrl: '/users/forgot-password' };

export type PasswordResetRequestResult =
  | { ok: true; redirectUrl: string }
  | { ok: false; message: string; redirectUrl: string };

export type ResetPasswordPageResolution =
  | { valid: true; token: string }
  | { valid: false; redirectUrl: string };

export type VerificationEmailRequestResult = {
  status: 'sent_by_user' | 'sent_by_token' | 'unauthenticated';
};

export type VerifyEmailPageResolution =
  | { action: 'render'; data: { remainingMs: number; user: User } }
  | { action: 'redirect'; redirectUrl: string }
  | { action: 'unauthenticated_redirect'; redirectUrl: '/login' };

@Injectable()
export class UserVerificationService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly emailService: EmailService,
  ) {}

  getPendingEmailStaleCutoff(now = Date.now()): Date {
    return new Date(
      now - PENDING_EMAIL_RETENTION_MS + EMAIL_CHANGE_TOKEN_TTL_MS,
    );
  }

  isPendingEmailStale(user: User, now = Date.now()): boolean {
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

  async clearStalePendingEmailIfNeeded(user: User): Promise<User> {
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

  async resolveForgotPasswordPage(
    token?: string,
    expired?: string,
  ): Promise<ForgotPasswordPageResolution> {
    if (expired) {
      return {
        action: 'expired_redirect',
        redirectUrl: '/users/forgot-password',
      };
    }

    if (!token) {
      return { action: 'render' };
    }

    try {
      const user = await this.findUserByTokenPassword(token);
      if (user.isVerified) {
        const remainingMs = await this.tokenPasswordExpired(token);
        if (remainingMs && remainingMs > 0) {
          return { action: 'render', data: { remainingMs } };
        }
      } else {
        return {
          action: 'unverified_redirect',
          redirectUrl: `/users/send-verify-email?token=${user.verificationToken ?? ''}`,
        };
      }
    } catch {
      // Token tidak ditemukan, expired, atau sudah di-null-kan setelah ganti password
    }

    return {
      action: 'expired_redirect',
      redirectUrl: '/users/forgot-password',
    };
  }

  async requestPasswordReset(
    forgotPasswordDto: ForgotPasswordDto,
  ): Promise<PasswordResetRequestResult> {
    try {
      const token = await this.forgotPassword(forgotPasswordDto);
      return {
        ok: true,
        redirectUrl: `/users/forgot-password?token=${token ?? ''}`,
      };
    } catch (error: unknown) {
      const message = extractUserErrorMessage(
        error,
        'Your email is not registered',
      );
      let redirectUrl = '/users/forgot-password';

      try {
        const user = await this.findUserByEmail(forgotPasswordDto.email);
        if (
          user &&
          user.resetPasswordToken &&
          user.resetPasswordExpires &&
          user.resetPasswordExpires > new Date()
        ) {
          redirectUrl = `/users/forgot-password?token=${user.resetPasswordToken}`;
        }
      } catch {
        // User tidak terdaftar di database, abaikan error pencarian
      }

      return {
        ok: false,
        message,
        redirectUrl,
      };
    }
  }

  async resolveResetPasswordPage(
    token: string,
    email: string,
  ): Promise<ResetPasswordPageResolution> {
    try {
      await this.validateResetToken(token);
      return { valid: true, token };
    } catch {
      const user = await this.findUserByEmail(email);
      return {
        valid: false,
        redirectUrl: `/users/forgot-password?token=${user.resetPasswordToken ?? ''}`,
      };
    }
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
      return user.resetPasswordExpires.getTime() - Date.now();
    }
    return undefined;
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

  async requestVerificationEmail(params: {
    userId?: string;
    token?: string;
  }): Promise<VerificationEmailRequestResult> {
    if (params.userId) {
      await this.resendVerificationByUser(params.userId);
      return { status: 'sent_by_user' };
    }

    if (params.token) {
      await this.sendVerificationEmail(params.token);
      return { status: 'sent_by_token' };
    }

    return { status: 'unauthenticated' };
  }

  async resolveVerifyEmailPage(
    params: { token?: string; userId?: string },
    findUserById: (id: string) => Promise<User | null>,
  ): Promise<VerifyEmailPageResolution> {
    if (params.token) {
      const remainingMs = await this.tokenExpired(params.token);
      const user = await this.findUserByToken(params.token);
      return {
        action: 'render',
        data: { remainingMs, user },
      };
    }

    if (params.userId) {
      const user = await findUserById(params.userId);
      if (!user) {
        return { action: 'redirect', redirectUrl: '/login' };
      }
      if (user.isVerified) {
        return {
          action: 'redirect',
          redirectUrl: user.role === 'user' ? '/users/profile' : '/dashboard',
        };
      }

      let remainingMs = 0;
      if (
        user.verificationToken &&
        user.verificationTokenExpires &&
        user.verificationTokenExpires > new Date()
      ) {
        remainingMs = user.verificationTokenExpires.getTime() - Date.now();
      }

      return {
        action: 'render',
        data: { remainingMs, user },
      };
    }

    return {
      action: 'unauthenticated_redirect',
      redirectUrl: '/login',
    };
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
