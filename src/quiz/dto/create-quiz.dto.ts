import { BadRequestException } from '@nestjs/common';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

export const MIN_QUIZ_SCORE = 0;
export const MAX_QUIZ_SCORE = 100;

export function validateQuizMinScore(rawMinScore: unknown): number {
  if (
    rawMinScore === undefined ||
    rawMinScore === null ||
    (typeof rawMinScore === 'string' && rawMinScore.trim() === '')
  ) {
    throw new BadRequestException('Minimum score is required');
  }

  const parsed =
    typeof rawMinScore === 'number' ? rawMinScore : Number(rawMinScore);

  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    throw new BadRequestException('Minimum score must be an integer');
  }

  if (parsed < MIN_QUIZ_SCORE) {
    throw new BadRequestException('Minimum score cannot be negative');
  }

  if (parsed > MAX_QUIZ_SCORE) {
    throw new BadRequestException(
      `Minimum score cannot exceed ${MAX_QUIZ_SCORE}`,
    );
  }

  return parsed;
}

export class CreateQuizDto {
  @IsString()
  @IsNotEmpty({ message: 'Quiz name is required' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  quizName: string;

  @Type(() => Number)
  @IsInt({ message: 'Minimum score must be an integer' })
  @Min(MIN_QUIZ_SCORE, { message: 'Minimum score cannot be negative' })
  @Max(MAX_QUIZ_SCORE, {
    message: `Minimum score cannot exceed ${MAX_QUIZ_SCORE}`,
  })
  minScore: number;

  @IsOptional()
  @IsUUID()
  weeksId?: string;

  @IsOptional()
  @IsUUID()
  syllabusId?: string;

  @Type(() => Number)
  @IsInt({ message: 'Duration must be an integer' })
  @Min(1, { message: 'Duration must be at least 1 minute' })
  duration: number;
}
