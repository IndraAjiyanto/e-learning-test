import * as bcrypt from 'bcrypt';
import { MigrationInterface, QueryRunner } from 'typeorm';

const DEFAULT_ACCOUNTS = [
  {
    username: 'super admin',
    email: 'super@gmail.com',
    role: 'super_admin',
  },
  {
    username: 'mentor',
    email: 'mentor@gmail.com',
    role: 'admin',
  },
  {
    username: 'indra',
    email: 'indra@gmail.com',
    role: 'user',
  },
] as const;

export class SeedDefaultAccounts1797402000000 implements MigrationInterface {
  name = 'SeedDefaultAccounts1797402000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hashedPassword = await bcrypt.hash('12345678', 10);

    for (const account of DEFAULT_ACCOUNTS) {
      const existing = (await queryRunner.query(
        `SELECT 1
         FROM "user"
         WHERE LOWER(TRIM("email")) = LOWER(TRIM($1))
            OR LOWER(TRIM("username")) = LOWER(TRIM($2))
         LIMIT 1`,
        [account.email, account.username],
      )) as unknown[];

      if (existing.length > 0) {
        continue;
      }

      await queryRunner.query(
        `INSERT INTO "user" (
          "username",
          "email",
          "password",
          "role",
          "isVerified",
          "createdAt",
          "updatedAt"
        )
        VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
        [account.username, account.email, hashedPassword, account.role, true],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const emails = DEFAULT_ACCOUNTS.map((account) => account.email);
    await queryRunner.query(
      `DELETE FROM "user"
       WHERE LOWER(TRIM("email")) IN ($1, $2, $3)`,
      emails,
    );
  }
}
