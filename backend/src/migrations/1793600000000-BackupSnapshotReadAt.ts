import { MigrationInterface, QueryRunner } from 'typeorm';

// Hora de la última lectura en vivo de cada fila del snapshot diario de backups. Permite a
// Monitoreo mostrar lo último guardado ("guardado HH:mm") mientras llegan las lecturas en vivo.
export class BackupSnapshotReadAt1793600000000 implements MigrationInterface {
  name = 'BackupSnapshotReadAt1793600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "veeam_daily_snapshots" ADD COLUMN IF NOT EXISTS "read_at" timestamptz`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "veeam_daily_snapshots" DROP COLUMN IF EXISTS "read_at"`);
  }
}
