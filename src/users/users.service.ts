import { Injectable } from '@nestjs/common';
import { CourseTypeEnum } from 'src/entities/types/course-type-enum';
import { User } from 'src/entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdatePasswordDto } from './dto/update-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserFilterQueryInput } from './mappers/user.mapper';
import {
  UploadedProfileOptions,
  UserAccountService,
} from './services/user-account.service';
import { UserProfileService } from './services/user-profile.service';
import { UserVerificationService } from './services/user-verification.service';

/**
 * Facade service untuk modul Users.
 *
 * Logika domain dipecah ke tiga sub-service:
 * - `UserVerificationService`: Token verifikasi email, lupa/reset password, & verifikasi ganti email.
 * - `UserAccountService`: CRUD akun user, validasi username/kepemilikan, password, & lifecycle foto profil.
 * - `UserProfileService`: Perakitan View-Model profil student/admin, statistik dashboard, & fragment tab.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly verificationService: UserVerificationService,
    private readonly accountService: UserAccountService,
    private readonly profileService: UserProfileService,
  ) {}

  // ======================== VERIFICATION & PASSWORD RESET ========================

  sendVerificationEmailToUser(user: User): Promise<User> {
    return this.verificationService.sendVerificationEmailToUser(user);
  }

  sendAdminVerificationEmailToUser(
    user: User,
    rawPassword?: string,
  ): Promise<User> {
    return this.verificationService.sendAdminVerificationEmailToUser(
      user,
      rawPassword,
    );
  }

  cleanupExpiredPendingEmails(): Promise<void> {
    return this.verificationService.cleanupExpiredPendingEmails();
  }

  verifyEmailChange(token: string): Promise<User> {
    return this.verificationService.verifyEmailChange(token);
  }

  forgotPassword(forgotPasswordDto: ForgotPasswordDto) {
    return this.verificationService.forgotPassword(forgotPasswordDto);
  }

  resolveForgotPasswordPage(token?: string, expired?: string) {
    return this.verificationService.resolveForgotPasswordPage(token, expired);
  }

  requestPasswordReset(forgotPasswordDto: ForgotPasswordDto) {
    return this.verificationService.requestPasswordReset(forgotPasswordDto);
  }

  resolveResetPasswordPage(token: string, email: string) {
    return this.verificationService.resolveResetPasswordPage(token, email);
  }

  resetPassword(resetPasswordDto: ResetPasswordDto) {
    return this.verificationService.resetPassword(resetPasswordDto);
  }

  tokenPasswordExpired(token: string) {
    return this.verificationService.tokenPasswordExpired(token);
  }

  verifyEmail(token: string) {
    return this.verificationService.verifyEmail(token);
  }

  sendVerificationEmail(token: string) {
    return this.verificationService.sendVerificationEmail(token);
  }

  resendVerificationByAdmin(userId: string) {
    return this.verificationService.resendVerificationByAdmin(userId);
  }

  resendVerificationByUser(userId: string) {
    return this.verificationService.resendVerificationByUser(userId);
  }

  requestVerificationEmail(params: { userId?: string; token?: string }) {
    return this.verificationService.requestVerificationEmail(params);
  }

  resolveVerifyEmailPage(params: { token?: string; userId?: string }) {
    return this.verificationService.resolveVerifyEmailPage(params, (id) =>
      this.findOne(id),
    );
  }

  findUserByTokenPassword(token: string) {
    return this.verificationService.findUserByTokenPassword(token);
  }

  tokenExpired(token: string) {
    return this.verificationService.tokenExpired(token);
  }

  findUserByToken(token: string) {
    return this.verificationService.findUserByToken(token);
  }

  findUserByEmail(email: string) {
    return this.verificationService.findUserByEmail(email);
  }

  validateResetToken(token: string) {
    return this.verificationService.validateResetToken(token);
  }

  // ======================== ACCOUNT & ADMIN CRUD ========================

  assertUsernameAvailable(
    username: string,
    excludeUserId?: string,
  ): Promise<void> {
    return this.accountService.assertUsernameAvailable(username, excludeUserId);
  }

  create(createUserDto: CreateUserDto, uploadedProfileUrl?: string) {
    return this.accountService.create(createUserDto, uploadedProfileUrl);
  }

  findByEmail(email: string): Promise<User | null> {
    return this.accountService.findByEmail(email);
  }

  findAllPaginated(params: {
    search?: string;
    role?: string;
    status?: string;
    page: number;
    limit: number;
  }) {
    return this.accountService.findAllPaginated(params);
  }

  filterAdminUsers(query: UserFilterQueryInput) {
    return this.accountService.filterAdminUsers(query);
  }

  findAll() {
    return this.accountService.findAll();
  }

  findOne(userId: string) {
    return this.accountService.findOne(userId);
  }

  updateSelfAccount(userId: string, updateUserDto: UpdateUserDto) {
    return this.accountService.updateSelfAccount(userId, updateUserDto);
  }

  updateOwnAccount(
    actorUserId: string,
    targetUserId: string,
    updateUserDto: UpdateUserDto,
  ) {
    return this.accountService.updateOwnAccount(
      actorUserId,
      targetUserId,
      updateUserDto,
    );
  }

  update(userId: string, updateUserDto: UpdateUserDto) {
    return this.accountService.update(userId, updateUserDto);
  }

  updateByAdmin(
    userId: string,
    updateUserDto: UpdateUserDto,
    options?: UploadedProfileOptions,
  ) {
    return this.accountService.updateByAdmin(userId, updateUserDto, options);
  }

  updatePassword(id: string, updatePasswordDto: UpdatePasswordDto) {
    return this.accountService.updatePassword(id, updatePasswordDto);
  }

  updateOwnPassword(
    actorUserId: string,
    targetUserId: string,
    updatePasswordDto: UpdatePasswordDto,
  ) {
    return this.accountService.updateOwnPassword(
      actorUserId,
      targetUserId,
      updatePasswordDto,
    );
  }

  updateProfile(userId: string, updateProfileDto: UpdateProfileDto) {
    return this.accountService.updateProfile(userId, updateProfileDto);
  }

  updateOwnProfilePhoto(
    actorUserId: string,
    targetUserId: string,
    updateProfileDto: UpdateProfileDto,
    options?: UploadedProfileOptions,
  ) {
    return this.accountService.updateOwnProfilePhoto(
      actorUserId,
      targetUserId,
      updateProfileDto,
      options,
    );
  }

  deleteFile(url: string) {
    return this.accountService.deleteFile(url);
  }

  remove(id: string) {
    return this.accountService.remove(id);
  }

  removeWithAssets(id: string) {
    return this.accountService.removeWithAssets(id);
  }

  // ======================== PROFILE SHELL, DASHBOARD & FRAGMENTS ========================

  findWithCourses(userId: string): Promise<User | null> {
    return this.profileService.findWithCourses(userId);
  }

  findPortfolio(userId: string) {
    return this.profileService.findPortfolio(userId);
  }

  findPortfolioTypeOptions(): Promise<CourseTypeEnum[]> {
    return this.profileService.findPortfolioTypeOptions();
  }

  findCertificateCourseIds(userId: string): Promise<string[]> {
    return this.profileService.findCertificateCourseIds(userId);
  }

  findCompletedCoursesByUser(userId: string) {
    return this.profileService.findCompletedCoursesByUser(userId);
  }

  findAllLogbooks(userId: string) {
    return this.profileService.findAllLogbooks(userId);
  }

  getDashboardData(userId: string) {
    return this.profileService.getDashboardData(userId);
  }

  getProfilePageData(
    userId: string,
    query?: { courseId?: unknown; tab?: unknown },
  ) {
    return this.profileService.getProfilePageData(userId, query);
  }

  getDashboardFragmentData(userId: string) {
    return this.profileService.getDashboardFragmentData(userId);
  }

  getPasswordViewData(currentUser?: { id?: string } | null) {
    return this.profileService.getPasswordViewData(currentUser);
  }

  getLearningFragmentData(userId: string) {
    return this.profileService.getLearningFragmentData(userId);
  }

  getPortfolioFragmentData(userId: string) {
    return this.profileService.getPortfolioFragmentData(userId);
  }
}
