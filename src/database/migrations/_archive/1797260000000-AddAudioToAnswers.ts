import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAudioToAnswers1797260000000 implements MigrationInterface {
  name = 'AddAudioToAnswers1797260000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "answers" ADD COLUMN IF NOT EXISTS "audio" character varying`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "answers" DROP COLUMN IF EXISTS "audio"`,
    );
  }
}
