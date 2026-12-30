import { MigrationInterface, QueryRunner } from 'typeorm';

// La config de Vencimientos vive en expiration_type_settings: se borran de odoo_config el JSON por tipo y
// los 3 campos globales anteriores (sin uso). El down reconstruye el JSON desde la tabla.
export class DropOdooExpirationConfig1794000000000 implements MigrationInterface {
  name = 'DropOdooExpirationConfig1794000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "odoo_config" DROP COLUMN IF EXISTS "expiration_type_configs"`);
    await queryRunner.query(`ALTER TABLE "odoo_config" DROP COLUMN IF EXISTS "expirations_helpdesk_team_id"`);
    await queryRunner.query(`ALTER TABLE "odoo_config" DROP COLUMN IF EXISTS "expirations_ticket_days_ahead"`);
    await queryRunner.query(`ALTER TABLE "odoo_config" DROP COLUMN IF EXISTS "expirations_tag_ids"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "odoo_config" ADD COLUMN "expirations_helpdesk_team_id" integer`);
    await queryRunner.query(`ALTER TABLE "odoo_config" ADD COLUMN "expirations_ticket_days_ahead" integer DEFAULT 30`);
    await queryRunner.query(`ALTER TABLE "odoo_config" ADD COLUMN "expirations_tag_ids" text DEFAULT '[]'`);
    await queryRunner.query(`ALTER TABLE "odoo_config" ADD COLUMN "expiration_type_configs" jsonb`);
    await queryRunner.query(`
      UPDATE "odoo_config" SET "expiration_type_configs" = (
        SELECT jsonb_object_agg(s."type", jsonb_build_object(
          'enabled', s."enabled",
          'helpdeskTeamId', s."helpdesk_team_id",
          'daysAhead', s."days_ahead",
          'tagIds', to_jsonb(s."tag_ids"),
          'taskName', s."task_name",
          'ticketDescription', s."ticket_description",
          'timesheetDescription', s."timesheet_description",
          'defaultTimeMinutes', s."default_time_minutes"
        ))
        FROM "expiration_type_settings" s
      )
    `);
  }
}
