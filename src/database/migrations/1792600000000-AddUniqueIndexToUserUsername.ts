import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUniqueIndexToUserUsername1792600000000
  implements MigrationInterface
{
  name = 'AddUniqueIndexToUserUsername1792600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const duplicateRows = (await queryRunner.query(
      `SELECT "id", TRIM("username") AS "baseUsername"
       FROM (
         SELECT
           "id",
           "username",
           ROW_NUMBER() OVER (
             PARTITION BY LOWER(TRIM("username"))
             ORDER BY "id" ASC
           ) AS rn
         FROM "user"
         WHERE "username" IS NOT NULL
       ) ranked
       WHERE rn > 1
       ORDER BY "id" ASC`,
    )) as Array<{ id: number | string; baseUsername: string }>;

    if (duplicateRows.length > 0) {
      const existingRows = (await queryRunner.query(
        `SELECT LOWER(TRIM("username")) AS "norm"
         FROM "user"
         WHERE "username" IS NOT NULL`,
      )) as Array<{ norm: string }>;

      const usedUsernames = new Set(existingRows.map((row) => row.norm));

      for (const row of duplicateRows) {
        let candidate = `${row.baseUsername}_${row.id}`;
        let suffix = 1;
        while (usedUsernames.has(candidate.toLowerCase())) {
          candidate = `${row.baseUsername}_${row.id}_${suffix}`;
          suffix += 1;
        }

        usedUsernames.add(candidate.toLowerCase());
        await queryRunner.query(
          `UPDATE "user" SET "username" = $1 WHERE "id" = $2`,
          [candidate, row.id],
        );
      }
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
