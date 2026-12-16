import { MigrationInterface, QueryRunner } from 'typeorm';

// Config por tipo de vencimiento en tabla propia (sale del JSON de credenciales de Odoo).
// Copia odoo_config.expiration_type_configs; los tipos activos arrancan con auto_ticket_since = now()
// para que el cron común no ticketee el backlog. La columna vieja se borra en DropOdooExpirationConfig.
export class ExpirationTypeSettings1793900000000 implements MigrationInterface {
  name = 'ExpirationTypeSettings1793900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "expiration_type_settings" (
        "type" varchar PRIMARY KEY,
        "enabled" boolean NOT NULL DEFAULT false,
        "days_ahead" integer NOT NULL,
        "helpdesk_team_id" integer,
        "tag_ids" integer[] NOT NULL DEFAULT '{}',
        "task_name" text,
        "ticket_description" text,
        "timesheet_description" text,
        "default_time_minutes" integer,
        "auto_ticket_since" TIMESTAMPTZ,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      INSERT INTO "expiration_type_settings" (
        "type", "enabled", "days_ahead", "helpdesk_team_id", "tag_ids", "task_name",
        "ticket_description", "timesheet_description", "default_time_minutes", "auto_ticket_since"
      )
      SELECT
        e.key,
        COALESCE((e.value->>'enabled')::boolean, false),
        COALESCE((e.value->>'daysAhead')::int, 15),
        (e.value->>'helpdeskTeamId')::int,
        COALESCE(
          ARRAY(SELECT jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(e.value->'tagIds') = 'array' THEN e.value->'tagIds' ELSE '[]'::jsonb END
          )::int),
          '{}'
        ),
        e.value->>'taskName',
        e.value->>'ticketDescription',
        e.value->>'timesheetDescription',
        (e.value->>'defaultTimeMinutes')::int,
        CASE WHEN COALESCE((e.value->>'enabled')::boolean, false) THEN now() ELSE NULL END
      FROM "odoo_config" o
      CROSS JOIN LATERAL jsonb_each(o."expiration_type_configs") e
      WHERE o."expiration_type_configs" IS NOT NULL
        AND jsonb_typeof(o."expiration_type_configs") = 'object'
        AND e.key IN ('asset_warranty', 'certificate', 'domain', 'software')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "expiration_type_settings"`);
  }
}
