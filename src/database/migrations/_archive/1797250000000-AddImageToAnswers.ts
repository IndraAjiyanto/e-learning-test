import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddImageToAnswers1797250000000 implements MigrationInterface {
  name = 'AddImageToAnswers1797250000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "answers" ADD COLUMN IF NOT EXISTS "image" character varying`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "answers" DROP COLUMN IF EXISTS "image"`,
    );
  }
}
