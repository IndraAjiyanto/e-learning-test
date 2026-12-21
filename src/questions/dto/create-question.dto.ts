import {
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateQuestionDto {
  @IsString()
  questionText: string;

  @IsUUID()
  quizId: string;

  @IsOptional()
  @IsIn(['multiple_choice', 'voice_note'])
  questionType?: 'multiple_choice' | 'voice_note';

  @IsOptional()
  @IsString()
  expectedAnswerText?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  similarityThreshold?: number;

  @IsOptional()
  @IsIn(['id-ID', 'en-US', 'ja-JP'])
  voiceLanguage?: 'id-ID' | 'en-US' | 'ja-JP';

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];

  @IsOptional()
  @IsString()
  image?: string | null;

  @IsOptional()
  @IsString()
  audio?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  answers?: number;
}
