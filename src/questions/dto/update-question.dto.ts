import { PartialType } from '@nestjs/mapped-types';
import { CreateQuestionDto } from './create-question.dto';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateQuestionDto extends PartialType(CreateQuestionDto) {
  @IsString()
  questionText: string;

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
  @IsString()
  image?: string | null;

  @IsOptional()
  @IsString()
  audio?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  answer?: string[];
}
