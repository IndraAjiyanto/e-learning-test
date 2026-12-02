import { IsOptional, IsString } from 'class-validator';

export class UpdatePasswordDto {
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @IsString()
  newPassword: string;

  @IsString()
  confirmPassword: string;
}
