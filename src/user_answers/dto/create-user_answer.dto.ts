import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UserAnswerDto {
  @IsOptional()
  @IsInt()
  answersId?: string | null;

  @IsUUID()
  questionsId: string;

  @IsUUID()
  userId: string;
}

export class CreateUserAnswerDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UserAnswerDto)
  answerUser: UserAnswerDto[];
}

export class SaveVoiceAnswerDto {
  @IsUUID()
  questionsId: string;

  @IsString()
  @IsNotEmpty({ message: 'Transcript text is required.' })
  transcriptText: string;
}
