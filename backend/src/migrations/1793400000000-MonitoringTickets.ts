import { MigrationInterface, QueryRunner } from 'typeorm';

// Tickets propios de Monitoreo (backups): un ticket abierto por ítem, hasta que el ítem deja de aparecer.
export class MonitoringTickets1793400000000 implements MigrationInterface {
  name = 'MonitoringTickets1793400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "monitoring_tickets" (
        "id"             uuid        NOT NULL DEFAULT uuid_generate_v4(),
        "item_id"        varchar     NOT NULL,
        "client_id"      uuid        NOT NULL,
        "odoo_ticket_id" integer     NOT NULL,
        "created_at"     TIMESTAMPTZ NOT NULL DEFAULT now(),
        "resolved_at"    TIMESTAMPTZ,
        CONSTRAINT "PK_monitoring_tickets" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_monitoring_tickets_open_item"
        ON "monitoring_tickets" ("item_id") WHERE "resolved_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."UQ_monitoring_tickets_open_item"`);
    await queryRunner.query(`DROP TABLE "monitoring_tickets"`);
  }
}
