import { BadRequestException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { isEmail } from 'class-validator';
import { User } from '../entities/user.entity';
import { UsersService } from 'src/users/users.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { EmailService } from 'src/common/email/email.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CoursesService } from 'src/courses/courses.service';
import { UserActivityService } from 'src/user_activity/user-activity.service';
import { assertStrongPassword } from 'src/common/utils/password.util';
import {
  isUsernameUniqueViolation,
  normalizeUsername,
  USERNAME_MAX_LENGTH,
  USERNAME_TAKEN_MESSAGE,
} from 'src/common/utils/username.util';
import {
  AuthSessionUser,
  CourseRegistrationViewResult,
  GoogleCallbackInfo,
  GoogleCallbackOutcome,
  LoginOutcome,
  PingResponse,
  RegisterAccountResult,
} from './auth.types';
import {
  buildBaseUsername,
  buildRegistrationRedirectUrl,
  GOOGLE_STUDENT_ONLY_MESSAGE,
  isGoogleLoginConfigured,
  parseLoginCredentials,
  resolveAuthenticatedRedirect,
  resolveGoogleCallbackOutcome,
  resolvePingResponse,
  resolvePostLoginOutcome,
} from './mappers/auth.mapper';

export interface GoogleOAuthUserPayload {
  googleId: string;
  email: string;
  name?: string;
  picture?: string | null;
}

@Injectable()
export class AuthService {
  constructor(
    private userService: UsersService,
    private coursesService: CoursesService,
    private emailService: EmailService,
    private userActivityService: UserActivityService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.userService.findByEmail(email);
    if (!user) {
      throw new BadRequestException('Invalid email or password');
    }
    if (!user.password) {
      throw new BadRequestException(
        'This account was registered with Google. Please sign in with Google or set a password via Forgot Password.',
      );
    }
    if (await bcrypt.compare(password, user.password)) {
      return user;
    }
    throw new BadRequestException('Invalid email or password');
  }

  private async generateUniqueUsername(
    name?: string,
    email?: string,
  ): Promise<string> {
    const base = normalizeUsername(buildBaseUsername(name, email));

    try {
      await this.userService.assertUsernameAvailable(base);
      return base;
    } catch {
      // Base username already exists; try numeric suffixes
    }

    for (let attempt = 0; attempt < 10; attempt++) {
      const suffix = `_${crypto.randomInt(1000, 9999)}`;
      const trimmedBase = base
        .slice(0, USERNAME_MAX_LENGTH - suffix.length)
        .trimEnd();
      const candidate = normalizeUsername(`${trimmedBase || 'user'}${suffix}`);
      try {
        await this.userService.assertUsernameAvailable(candidate);
        return candidate;
      } catch {
        // Collision, retry
      }
    }

    const fallbackSuffix = `_${crypto.randomBytes(3).toString('hex')}`;
    const trimmedBase = base
      .slice(0, USERNAME_MAX_LENGTH - fallbackSuffix.length)
      .trimEnd();
    return normalizeUsername(`${trimmedBase || 'user'}${fallbackSuffix}`);
  }

  async validateOrCreateGoogleUser(
    payload: GoogleOAuthUserPayload,
  ): Promise<User> {
    const normalizedEmail = payload.email.trim().toLowerCase();

    let user = await this.userRepository.findOne({
      where: { googleId: payload.googleId },
    });

    if (!user) {
      user = await this.userRepository
        .createQueryBuilder('user')
        .where('LOWER(TRIM(user.email)) = :email', { email: normalizedEmail })
        .getOne();
    }

    if (user) {
      if (user.role !== 'user') {
        throw new BadRequestException(GOOGLE_STUDENT_ONLY_MESSAGE);
      }

      let hasChanges = false;
      if (!user.googleId) {
        user.googleId = payload.googleId;
        hasChanges = true;
      }
      if (!user.isVerified) {
        user.isVerified = true;
        user.verificationToken = null;
        user.verificationTokenExpires = null;
        hasChanges = true;
      }
      const picture = payload.picture?.trim() || null;
      if (!user.profile?.trim() && picture) {
        user.profile = picture;
        hasChanges = true;
      }

      return hasChanges ? await this.userRepository.save(user) : user;
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      const username = await this.generateUniqueUsername(
        payload.name,
        normalizedEmail,
      );
      const newUser = this.userRepository.create({
        username,
        email: normalizedEmail,
        googleId: payload.googleId,
        password: null,
        profile: payload.picture ?? null,
        role: 'user',
        isVerified: true,
      });

      try {
        return await this.userRepository.save(newUser);
      } catch (error) {
        if (isUsernameUniqueViolation(error) && attempt < 2) {
          continue;
        }
        throw error;
      }
    }

    throw new BadRequestException('Failed to create Google account');
  }

  async createAcount(createUserDto: CreateUserDto) {
    assertStrongPassword(createUserDto.password);
    createUserDto.username = normalizeUsername(createUserDto.username);

    if (createUserDto.password !== createUserDto.confirm_password) {
      throw new BadRequestException('Password does not match');
    }

    // No global ValidationPipe, so the DTO's @IsEmail is not enforced: a blank
    // email used to be saved and then fail in nodemailer ("No recipients defined").
    createUserDto.email =
      typeof createUserDto.email === 'string' ? createUserDto.email.trim() : '';
    if (!isEmail(createUserDto.email)) {
      throw new BadRequestException('A valid email address is required');
    }

    const existingUser = await this.userRepository.findOne({
      where: { email: createUserDto.email },
    });
    if (existingUser) {
      throw new BadRequestException('Email is already registered');
    }
    await this.userService.assertUsernameAvailable(createUserDto.username);

    const resetToken = crypto.randomBytes(32).toString('hex');

    const hashedToken = crypto
      .createHash('sha256')
      .update(resetToken)
      .digest('hex');
    createUserDto.verificationToken = hashedToken;
    createUserDto.verificationTokenExpires = new Date(Date.now() + 60000);

    try {
      const user_data = this.userRepository.create({
        ...createUserDto,
        isVerified: false,
      });
      const user = await this.userRepository.save(user_data);
      try {
        await this.emailService.sendVerificationEmail(
          createUserDto.email,
          resetToken,
          createUserDto.username,
        );
      } catch (emailError) {
        console.error(
          'Failed to send verification email:',
          emailError instanceof Error ? emailError.message : String(emailError),
        );
        throw new BadRequestException(
          'Verification email could not be sent. Please try again later.',
        );
      }
      return user;
    } catch (error) {
      if (isUsernameUniqueViolation(error)) {
        throw new BadRequestException(USERNAME_TAKEN_MESSAGE);
      }
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Registration failed',
      );
    }
  }

  async findAllCourses() {
    return await this.coursesService.findAllLaunch();
  }

  async findCourse(id: string) {
    return await this.coursesService.findOne(id);
  }

  resolveAuthenticatedRedirect(user?: AuthSessionUser | null): string | null {
    return resolveAuthenticatedRedirect(user);
  }

  async resolveCourseRegistrationPage(
    courseId: string,
    user?: Express.UserPayload | null,
  ): Promise<CourseRegistrationViewResult> {
    const course = await this.findCourse(courseId);
    if (!user) {
      return { view: 'login' };
    }
    return { view: 'user/mycourse', data: { user, course } };
  }

  async registerAccountWithRedirect(
    createUserDto: CreateUserDto,
  ): Promise<RegisterAccountResult> {
    const user = await this.createAcount(createUserDto);
    return {
      user,
      redirectUrl: buildRegistrationRedirectUrl(user.verificationToken),
    };
  }

  async authenticateWithPassword(
    body?: Record<string, unknown> | null,
  ): Promise<LoginOutcome> {
    const { email, password } = parseLoginCredentials(body);
    const user = await this.validateUser(email, password);
    if (!user) {
      throw new BadRequestException('Invalid email or password');
    }
    return resolvePostLoginOutcome(user);
  }

  isGoogleLoginAvailable(): boolean {
    return isGoogleLoginConfigured();
  }

  resolveGoogleCallback(
    err: unknown,
    user: Express.UserPayload | false | null,
    info?: GoogleCallbackInfo,
  ): GoogleCallbackOutcome {
    return resolveGoogleCallbackOutcome(err, user, info);
  }

  async markUserActive(userId: string, sessionId?: string): Promise<void> {
    await this.userActivityService
      .markActive(userId, sessionId)
      .catch(() => undefined);
  }

  async markUserInactive(userId?: string): Promise<void> {
    if (!userId) {
      return;
    }
    await this.userActivityService.markInactive(userId).catch(() => undefined);
  }

  getPingResponse(user?: { id: string } | null): PingResponse {
    return resolvePingResponse(user);
  }
}
