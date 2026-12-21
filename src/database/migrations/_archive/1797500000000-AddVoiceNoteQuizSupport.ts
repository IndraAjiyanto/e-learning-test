import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVoiceNoteQuizSupport1797500000000 implements MigrationInterface {
  name = 'AddVoiceNoteQuizSupport1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "questionType" character varying NOT NULL DEFAULT 'multiple_choice'`,
    );
    await queryRunner.query(
      `ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "expectedAnswerText" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "similarityThreshold" integer NOT NULL DEFAULT 75`,
    );
    await queryRunner.query(
      `ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "voiceLanguage" character varying NOT NULL DEFAULT 'id-ID'`,
    );

    await queryRunner.query(
      `ALTER TABLE "user_answers" ADD COLUMN IF NOT EXISTS "voiceAudioUrl" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_answers" ADD COLUMN IF NOT EXISTS "transcriptText" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_answers" ADD COLUMN IF NOT EXISTS "similarityScore" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_answers" ADD COLUMN IF NOT EXISTS "isCorrect" boolean`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_answers" ADD COLUMN IF NOT EXISTS "voiceAttemptCount" integer NOT NULL DEFAULT 0`,
    );

    await queryRunner.query(
      `ALTER TABLE "scores" ADD COLUMN IF NOT EXISTS "details" text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "scores" DROP COLUMN IF EXISTS "details"`,
    );

    await queryRunner.query(
      `ALTER TABLE "user_answers" DROP COLUMN IF EXISTS "voiceAttemptCount"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_answers" DROP COLUMN IF EXISTS "isCorrect"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_answers" DROP COLUMN IF EXISTS "similarityScore"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_answers" DROP COLUMN IF EXISTS "transcriptText"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_answers" DROP COLUMN IF EXISTS "voiceAudioUrl"`,
    );

    await queryRunner.query(
      `ALTER TABLE "questions" DROP COLUMN IF EXISTS "voiceLanguage"`,
    );
    await queryRunner.query(
      `ALTER TABLE "questions" DROP COLUMN IF EXISTS "similarityThreshold"`,
    );
    await queryRunner.query(
      `ALTER TABLE "questions" DROP COLUMN IF EXISTS "expectedAnswerText"`,
    );
    await queryRunner.query(
      `ALTER TABLE "questions" DROP COLUMN IF EXISTS "questionType"`,
    );
  }
}
