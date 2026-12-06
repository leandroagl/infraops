import { MigrationInterface, QueryRunner } from 'typeorm';

// Reglas de desvío como catálogo: el operador pasa al registry, el equipo a odoo_config (Soporte),
// los tags a deviation_type_settings (por tipo) y se suman excepciones por cliente.
export class DeviationRulesCatalog1793300000000 implements MigrationInterface {
  name = 'DeviationRulesCatalog1793300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "deviation_type_settings" (
        "task_type"  "public"."tasks_type_enum" NOT NULL,
        "tag_ids"    integer[]   NOT NULL DEFAULT '{}',
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_deviation_type_settings" PRIMARY KEY ("task_type")
      )
    `);
    await queryRunner.query(`
      INSERT INTO "deviation_type_settings" ("task_type", "tag_ids")
      SELECT "task_type", array_agg(DISTINCT t ORDER BY t)
      FROM "deviation_rules", unnest("tag_ids") AS t
      GROUP BY "task_type"
    `);

    // Comparar el equipo de las reglas con el de Soporte y dejarlo en el log del deploy.
    // No corta la migración: el entrypoint corre migraciones con set -e y el backend quedaría caído.
    const [teams] = await queryRunner.query(`
      SELECT
        (SELECT "support_helpdesk_team_id" FROM "odoo_config" LIMIT 1) AS "support",
        ARRAY(SELECT DISTINCT "helpdesk_team_id" FROM "deviation_rules"
              WHERE "helpdesk_team_id" IS NOT NULL ORDER BY 1) AS "rules"
    `);
    const ruleTeams: number[] = teams?.rules ?? [];
    const support: number | null = teams?.support ?? null;
    if (ruleTeams.length > 0 && (ruleTeams.length > 1 || (support !== null && support !== ruleTeams[0]))) {
      console.warn(
        `[DeviationRulesCatalog] ATENCIÓN: las reglas de desvío usaban el equipo Odoo ${ruleTeams.join(', ')} ` +
          `y el equipo de Soporte configurado es ${support ?? 'ninguno'}. Desde ahora los tickets de desvío van a ` +
          `Soporte: revisar Admin → Integraciones → Odoo.`,
      );
    } else {
      console.log(
        `[DeviationRulesCatalog] Equipo de tickets de desvío: ${support ?? ruleTeams[0] ?? 'sin configurar'} (sin cambios).`,
      );
    }

    // Si Soporte no está configurado y todas las reglas usan el mismo equipo, ese es el de Soporte.
    await queryRunner.query(`
      UPDATE "odoo_config"
      SET "support_helpdesk_team_id" = (SELECT MIN("helpdesk_team_id") FROM "deviation_rules")
      WHERE "support_helpdesk_team_id" IS NULL
        AND (SELECT COUNT(DISTINCT "helpdesk_team_id") FROM "deviation_rules"
             WHERE "helpdesk_team_id" IS NOT NULL) = 1
    `);

    await queryRunner.query(`
      CREATE TABLE "deviation_rule_client_overrides" (
        "id"               uuid        NOT NULL DEFAULT uuid_generate_v4(),
        "task_type"        "public"."tasks_type_enum" NOT NULL,
        "signal_key"       varchar     NOT NULL,
        "client_id"        uuid        NOT NULL,
        "enabled"          boolean     NOT NULL DEFAULT true,
        "threshold_number" numeric,
        "created_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_deviation_rule_client_overrides" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_deviation_overrides_task_signal_client" UNIQUE ("task_type", "signal_key", "client_id"),
        CONSTRAINT "FK_deviation_overrides_client" FOREIGN KEY ("client_id")
          REFERENCES "clients"("id") ON DELETE CASCADE
      )
    `);

    // "= No" en una booleana no tenía sentido: se migra apagada.
    await queryRunner.query(`UPDATE "deviation_rules" SET "enabled" = false WHERE "threshold_boolean" = false`);

    // El tipo deviation_rules_operator_enum no se dropea: lo usa maintenance_deviations.operator.
    await queryRunner.query(`
      ALTER TABLE "deviation_rules"
        DROP COLUMN "operator",
        DROP COLUMN "threshold_boolean",
        DROP COLUMN "helpdesk_team_id",
        DROP COLUMN "tag_ids"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "deviation_rules"
        ADD COLUMN "operator" "public"."deviation_rules_operator_enum",
        ADD COLUMN "threshold_boolean" boolean,
        ADD COLUMN "helpdesk_team_id" integer,
        ADD COLUMN "tag_ids" integer[] NOT NULL DEFAULT '{}'
    `);
    // Mapa fijo de operadores al momento de esta migración (señales numéricas del registry).
    await queryRunner.query(`
      UPDATE "deviation_rules" SET "operator" = CASE "signal_key"
        WHEN 'maxUsedSpacePct'      THEN 'gte'
        WHEN 'maxLicenseUsagePct'   THEN 'gt'
        WHEN 'minLicenseUsagePct'   THEN 'lt'
        WHEN 'totalOfflineDevices'  THEN 'gt'
        WHEN 'totalOutdatedDevices' THEN 'gt'
        ELSE 'eq' END::"public"."deviation_rules_operator_enum"
    `);
    await queryRunner.query(`
      UPDATE "deviation_rules" SET "threshold_boolean" = true WHERE "operator" = 'eq'
    `);
    await queryRunner.query(`
      UPDATE "deviation_rules" r SET "tag_ids" = s."tag_ids"
      FROM "deviation_type_settings" s WHERE s."task_type" = r."task_type"
    `);
    await queryRunner.query(`
      UPDATE "deviation_rules" SET "helpdesk_team_id" = (SELECT "support_helpdesk_team_id" FROM "odoo_config" LIMIT 1)
    `);
    await queryRunner.query(`ALTER TABLE "deviation_rules" ALTER COLUMN "operator" SET NOT NULL`);
    await queryRunner.query(`DROP TABLE "deviation_rule_client_overrides"`);
    await queryRunner.query(`DROP TABLE "deviation_type_settings"`);
  }
}
