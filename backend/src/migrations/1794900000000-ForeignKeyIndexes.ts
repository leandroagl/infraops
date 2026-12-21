import { MigrationInterface, QueryRunner } from 'typeorm';

// Postgres no indexa las FK solas: /tasks filtra por cliente y técnico, y los logs se buscan
// por técnico (métricas). maintenance_logs.task_id ya es unique → ya tiene índice.
export class ForeignKeyIndexes1794900000000 implements MigrationInterface {
  name = 'ForeignKeyIndexes1794900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_tasks_client_id" ON "tasks" ("client_id")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_tasks_technician_id" ON "tasks" ("technician_id")`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_maintenance_logs_technician_id" ON "maintenance_logs" ("technician_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_maintenance_logs_technician_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tasks_technician_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tasks_client_id"`);
  }
}
