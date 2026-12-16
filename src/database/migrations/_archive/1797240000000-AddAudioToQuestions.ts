import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAudioToQuestions1797240000000 implements MigrationInterface {
  name = 'AddAudioToQuestions1797240000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "audio" character varying`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "questions" DROP COLUMN IF EXISTS "audio"`,
    );
  }
}
