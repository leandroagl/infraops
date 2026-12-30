import { MigrationInterface, QueryRunner } from 'typeorm';

// Config del resumen diario de vencimientos SLA (Admin → Automatización → Resumen SLA).
// Una sola fila; los equipos se cargan desde Odoo la primera vez que se lee (teams_initialized).
export class SlaDigestSettings1794500000000 implements MigrationInterface {
  name = 'SlaDigestSettings1794500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "sla_digest_settings" (
        "id" integer NOT NULL,
        "enabled" boolean NOT NULL DEFAULT true,
        "send_time" character varying(5) NOT NULL DEFAULT '09:00',
        "weekdays" integer array NOT NULL DEFAULT '{1,2,3,4,5}',
        "team_ids" integer array NOT NULL DEFAULT '{}',
        "teams_initialized" boolean NOT NULL DEFAULT false,
        "last_sent_on" date,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sla_digest_settings" PRIMARY KEY ("id")
      )`);
    await queryRunner.query(`INSERT INTO "sla_digest_settings" ("id") VALUES (1)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "sla_digest_settings"`);
  }
}
