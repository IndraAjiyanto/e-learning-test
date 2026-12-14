import {
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateQuestionDto {
  @IsString()
  questionText: string;

  @IsUUID()
  quizId: string;

  @IsArray()
  @IsString({ each: true })
  options: string[];

  @IsOptional()
  @IsString()
  image?: string | null;

  @IsOptional()
  @IsString()
  audio?: string | null;

  @IsNumber()
  answers: number;
}
