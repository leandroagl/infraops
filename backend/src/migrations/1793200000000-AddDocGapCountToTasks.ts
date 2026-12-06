import { MigrationInterface, QueryRunner } from 'typeorm';

// Faltantes de documentación InfraDoc del mantenimiento de servidores (chip y filtro en /tasks).
export class AddDocGapCountToTasks1793200000000 implements MigrationInterface {
  name = 'AddDocGapCountToTasks1793200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "doc_gap_count" integer NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN IF EXISTS "doc_gap_count"`);
  }
}
