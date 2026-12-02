import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGoogleAuthAndPendingEmailToUser1792700000000 implements MigrationInterface {
  name = 'AddGoogleAuthAndPendingEmailToUser1792700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" ALTER COLUMN "password" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "googleId" character varying`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_user_google_id_unique"
       ON "user" ("googleId")
       WHERE "googleId" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "pendingEmail" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "pendingEmailToken" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "pendingEmailExpires" timestamp`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN IF EXISTS "pendingEmailExpires"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN IF EXISTS "pendingEmailToken"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN IF EXISTS "pendingEmail"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_user_google_id_unique"`);
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN IF EXISTS "googleId"`,
    );

    const nullPasswords = (await queryRunner.query(
      `SELECT 1 FROM "user" WHERE "password" IS NULL LIMIT 1`,
    )) as unknown[];
    if (nullPasswords.length > 0) {
      throw new Error(
        'Cannot revert password column to NOT NULL while users without a password exist.',
      );
    }

    await queryRunner.query(
      `ALTER TABLE "user" ALTER COLUMN "password" SET NOT NULL`,
    );
  }
}
