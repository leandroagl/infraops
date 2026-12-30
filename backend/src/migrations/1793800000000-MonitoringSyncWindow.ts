import { MigrationInterface, QueryRunner } from 'typeorm';

// Ventana de sincronización: last_synced_at por fuente y window_start_at por ítem (último sync previo a verlo).
export class MonitoringSyncWindow1793800000000 implements MigrationInterface {
  name = 'MonitoringSyncWindow1793800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "monitoring_source_settings" ADD COLUMN "last_synced_at" TIMESTAMPTZ`);
    await queryRunner.query(`ALTER TABLE "monitoring_item_first_seen" ADD COLUMN "window_start_at" TIMESTAMPTZ`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "monitoring_item_first_seen" DROP COLUMN "window_start_at"`);
    await queryRunner.query(`ALTER TABLE "monitoring_source_settings" DROP COLUMN "last_synced_at"`);
  }
}
