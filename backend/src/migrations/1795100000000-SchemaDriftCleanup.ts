import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Cierra el drift entre entidades y base (las entidades se ajustaron para describir la base real).
 * Los dos únicos cambios reales de esquema:
 *  - tasks_type_enum sin 'SERVER_MAINTENANCE' (reemplazado en 1782432000000; ninguna fila lo usa).
 *    Postgres no permite quitar un valor de un enum: se recrea el tipo y se convierten las 6 columnas.
 *  - task_type_config.ticket_title: columna huérfana (ninguna entidad ni código la usa).
 */
const TASK_TYPE_COLUMNS: Array<[table: string, column: string]> = [
  ['tasks', 'type'],
  ['task_type_config', 'task_type'],
  ['deviation_rules', 'task_type'],
  ['deviation_rule_client_overrides', 'task_type'],
  ['deviation_type_settings', 'task_type'],
  ['maintenance_deviations', 'task_type'],
];

// Mismo orden que el enum TaskType (task-type.enum.ts).
const TASK_TYPES = [
  'SERVER_HOST_MAINTENANCE',
  'WINDOWS_DOMAIN_MAINTENANCE',
  'QNAP_MAINTENANCE',
  'VEEAM_BACKUP',
  'ROUTER_MAINTENANCE',
  'TERMINAL_MAINTENANCE',
  'SITE_VISIT',
  'AV_CONTROL',
  'UPS_CONTROL',
  'ENDPOINT_INVENTORY',
  'EXPIRATION_CONTROL',
];

// Orden original de la base, para el down.
const LEGACY_TASK_TYPES = [
  'SERVER_MAINTENANCE',
  'TERMINAL_MAINTENANCE',
  'SITE_VISIT',
  'AV_CONTROL',
  'UPS_CONTROL',
  'ENDPOINT_INVENTORY',
  'QNAP_MAINTENANCE',
  'VEEAM_BACKUP',
  'SERVER_HOST_MAINTENANCE',
  'WINDOWS_DOMAIN_MAINTENANCE',
  'ROUTER_MAINTENANCE',
  'EXPIRATION_CONTROL',
];

export class SchemaDriftCleanup1795100000000 implements MigrationInterface {
  name = 'SchemaDriftCleanup1795100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Por si algún server quedó con una fila vieja (mismo criterio que 1782432000000).
    await queryRunner.query(
      `UPDATE "tasks" SET "type" = 'WINDOWS_DOMAIN_MAINTENANCE' WHERE "type"::text = 'SERVER_MAINTENANCE'`,
    );
    await this.recreateTaskTypeEnum(queryRunner, TASK_TYPES);
    await queryRunner.query(`ALTER TABLE "task_type_config" DROP COLUMN IF EXISTS "ticket_title"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "task_type_config" ADD COLUMN "ticket_title" text`);
    await this.recreateTaskTypeEnum(queryRunner, LEGACY_TASK_TYPES);
  }

  private async recreateTaskTypeEnum(queryRunner: QueryRunner, values: string[]): Promise<void> {
    await queryRunner.query(`ALTER TYPE "public"."tasks_type_enum" RENAME TO "tasks_type_enum_old"`);
    await queryRunner.query(
      `CREATE TYPE "public"."tasks_type_enum" AS ENUM(${values.map((v) => `'${v}'`).join(', ')})`,
    );
    for (const [table, column] of TASK_TYPE_COLUMNS) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ALTER COLUMN "${column}" TYPE "public"."tasks_type_enum" USING "${column}"::text::"public"."tasks_type_enum"`,
      );
    }
    await queryRunner.query(`DROP TYPE "public"."tasks_type_enum_old"`);
  }
}
