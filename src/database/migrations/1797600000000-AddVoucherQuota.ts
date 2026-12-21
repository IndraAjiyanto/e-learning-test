import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVoucherQuota1797600000000 implements MigrationInterface {
  name = 'AddVoucherQuota1797600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "voucher" ADD COLUMN IF NOT EXISTS "quota" integer`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "voucher" DROP COLUMN IF EXISTS "quota"`,
    );
  }
}
