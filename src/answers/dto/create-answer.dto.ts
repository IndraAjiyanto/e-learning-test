import { IsBoolean, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateAnswerDto {
  @IsString()
  answer: string;

  @IsOptional()
  @IsString()
  image?: string | null;

  @IsOptional()
  @IsString()
  audio?: string | null;

  @IsBoolean()
  is_correct: boolean;

  @IsUUID()
  questionsId: string;
}
