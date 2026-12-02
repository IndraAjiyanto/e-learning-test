import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEnrollmentTimestampToUserCourse1792500000000
  implements MigrationInterface
{
  name = 'AddEnrollmentTimestampToUserCourse1792500000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "user_courses" ADD COLUMN IF NOT EXISTS "enrolledAt" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "user_courses" DROP COLUMN IF EXISTS "enrolledAt"`,
    );
  }
}
