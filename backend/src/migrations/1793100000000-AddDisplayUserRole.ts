import { MigrationInterface, QueryRunner } from 'typeorm';

// Rol DISPLAY: cuentas de pantalla (tele) que solo leen el dashboard.
export class AddDisplayUserRole1793100000000 implements MigrationInterface {
  name = 'AddDisplayUserRole1793100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."users_role_enum" ADD VALUE IF NOT EXISTS 'DISPLAY'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Postgres no permite quitar un valor de un enum: se recrea el tipo sin DISPLAY.
    const rows = (await queryRunner.query(
      `SELECT COUNT(*)::text AS count FROM "users" WHERE "role" = 'DISPLAY'`,
    )) as { count: string }[];
    if (Number(rows[0].count) > 0) {
      throw new Error(
        'Hay usuarios con rol DISPLAY: cambiales el rol o eliminalos antes de revertir esta migración',
      );
    }
    await queryRunner.query(
      `ALTER TYPE "public"."users_role_enum" RENAME TO "users_role_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."users_role_enum" AS ENUM('ADMIN', 'TL', 'TECHNICIAN', 'COORDINATOR')`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" TYPE "public"."users_role_enum" USING "role"::text::"public"."users_role_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."users_role_enum_old"`);
  }
}
