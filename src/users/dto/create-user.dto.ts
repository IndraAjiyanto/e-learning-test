import {
  IsArray,
  IsDate,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserRole } from 'src/entities/user.entity';
import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
} from 'src/common/utils/username.util';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(USERNAME_MIN_LENGTH)
  @MaxLength(USERNAME_MAX_LENGTH)
  username: string;

  @IsEmail()
  email: string;

  @IsString()
  password: string;

  @IsString()
  confirm_password: string;

  @IsString()
  @IsOptional()
  verificationToken: string;

  @IsDate()
  @IsOptional()
  verificationTokenExpires: Date;

  @IsString()
  profile: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  courseId?: string[];

  @IsEnum(['super_admin', 'admin', 'user'])
  @IsOptional()
  role?: UserRole;
}
