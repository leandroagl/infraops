import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ciclo de vida del vínculo alerta UniFi → ticket: cerrado en Odoo, nota de recuperado enviada y
 * etiqueta con los nombres de UniFi (para la nota cuando la alerta ya no está).
 */
export class UnifiTicketsLifecycle1795200000000 implements MigrationInterface {
  name = 'UnifiTicketsLifecycle1795200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "unifi_tickets"
        ADD COLUMN "closed_at" timestamptz NULL,
        ADD COLUMN "recovered_at" timestamptz NULL,
        ADD COLUMN "label" varchar NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "unifi_tickets"
        DROP COLUMN "label",
        DROP COLUMN "recovered_at",
        DROP COLUMN "closed_at"
    `);
  }
}
