import { MigrationInterface, QueryRunner } from 'typeorm';

// Tickets de la fuente PRTG: aviso de recuperación y etiqueta para mostrarlos sin releer PRTG.
// odoo_ticket_log.source es varchar(20) sin check: 'PRTG' entra sin cambios.
export class MonitoringTicketsPrtg1794800000000 implements MigrationInterface {
  name = 'MonitoringTicketsPrtg1794800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "monitoring_tickets" ADD "recovered_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "monitoring_tickets" ADD "label" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "monitoring_tickets" DROP COLUMN "label"`);
    await queryRunner.query(`ALTER TABLE "monitoring_tickets" DROP COLUMN "recovered_at"`);
  }
}
