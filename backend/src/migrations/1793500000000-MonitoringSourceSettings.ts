import { MigrationInterface, QueryRunner } from 'typeorm';

// Ruta del ticket (equipo + tags de Odoo) por fuente de Monitoreo; una fila por fuente.
export class MonitoringSourceSettings1793500000000 implements MigrationInterface {
  name = 'MonitoringSourceSettings1793500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "monitoring_source_settings" (
        "source"           varchar NOT NULL,
        "helpdesk_team_id" integer,
        "tag_ids"          integer[] NOT NULL DEFAULT '{}',
        CONSTRAINT "PK_monitoring_source_settings" PRIMARY KEY ("source")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "monitoring_source_settings"`);
  }
}
