import { MigrationInterface, QueryRunner } from 'typeorm';

export class MakeCourseScheduleDatesNullable1792800000000
  implements MigrationInterface
{
  name = 'MakeCourseScheduleDatesNullable1792800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "course" ALTER COLUMN "startDate" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "course" ALTER COLUMN "startEnd" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "course" SET "startDate" = COALESCE("startDate", "createdAt", NOW()) WHERE "startDate" IS NULL`,
    );
    await queryRunner.query(
      `UPDATE "course" SET "startEnd" = COALESCE("startEnd", "startDate", "createdAt", NOW()) WHERE "startEnd" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "course" ALTER COLUMN "startDate" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "course" ALTER COLUMN "startEnd" SET NOT NULL`,
    );
  }
}
