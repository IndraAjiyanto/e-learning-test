import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUniqueIndexToUserUsername1792600000000
  implements MigrationInterface
{
  name = 'AddUniqueIndexToUserUsername1792600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const duplicates: unknown[] = await queryRunner.query(
      `SELECT 1
       FROM "user"
       WHERE "username" IS NOT NULL
       GROUP BY LOWER(TRIM("username"))
       HAVING COUNT(*) > 1
       LIMIT 1`,
    );
    if (duplicates.length > 0) {
      throw new Error(
        'Cannot add unique username index: resolve existing case-insensitive duplicate usernames first.',
      );
    }

    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_user_username_unique_lower"
       ON "user" (LOWER(TRIM("username")))
       WHERE "username" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_user_username_unique_lower"`,
    );
  }
}
