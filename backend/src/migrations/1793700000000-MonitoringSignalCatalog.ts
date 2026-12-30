import { MigrationInterface, QueryRunner } from 'typeorm';

// Catálogo de señales de Backups y Red: reglas, excepciones por cliente y first-seen de ítems.
// Copia la config de auto-tickets UniFi (unifi_auto_config, que se conserva) al nuevo modelo.
export class MonitoringSignalCatalog1793700000000 implements MigrationInterface {
  name = 'MonitoringSignalCatalog1793700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "monitoring_signal_rules" (
        "id"                 uuid        NOT NULL DEFAULT uuid_generate_v4(),
        "signal_key"         varchar     NOT NULL,
        "enabled"            boolean     NOT NULL DEFAULT true,
        "auto_ticket"        boolean     NOT NULL DEFAULT false,
        "threshold_number"   numeric,
        "ticket_title"       text,
        "ticket_description" text,
        "auto_ticket_since"  TIMESTAMPTZ,
        "created_at"         TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at"         TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_monitoring_signal_rules" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_monitoring_signal_rules_key" UNIQUE ("signal_key")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "monitoring_signal_client_overrides" (
        "id"               uuid        NOT NULL DEFAULT uuid_generate_v4(),
        "signal_key"       varchar     NOT NULL,
        "client_id"        uuid        NOT NULL,
        "enabled"          boolean     NOT NULL DEFAULT true,
        "threshold_number" numeric,
        "created_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_monitoring_signal_client_overrides" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_monitoring_overrides_signal_client" UNIQUE ("signal_key", "client_id"),
        CONSTRAINT "FK_monitoring_overrides_client" FOREIGN KEY ("client_id")
          REFERENCES "clients"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "monitoring_item_first_seen" (
        "item_id"          varchar     NOT NULL,
        "first_seen_at"    TIMESTAMPTZ NOT NULL DEFAULT now(),
        "auto_ticketed_at" TIMESTAMPTZ,
        CONSTRAINT "PK_monitoring_item_first_seen" PRIMARY KEY ("item_id")
      )
    `);

    // Auto-tickets UniFi: solo si estaban habilitados (fila id = 1). auto_ticket_since NULL = sin corte.
    await queryRunner.query(`
      INSERT INTO "monitoring_signal_rules" ("signal_key", "auto_ticket")
      SELECT s.key, true
        FROM "unifi_auto_config" c
        JOIN (VALUES
          ('network.wan_down', 'critical'),
          ('network.console_offline', 'critical'),
          ('network.wan_failover', 'high'),
          ('network.device_offline', 'high')
        ) AS s(key, severity) ON s.severity = ANY(c.severities)
       WHERE c.id = 1 AND c.enabled = true
      ON CONFLICT ("signal_key") DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO "monitoring_source_settings" ("source", "helpdesk_team_id", "tag_ids")
      SELECT 'NETWORK', c.helpdesk_team_id, c.tag_ids FROM "unifi_auto_config" c WHERE c.id = 1
      ON CONFLICT ("source") DO UPDATE
        SET "helpdesk_team_id" = EXCLUDED."helpdesk_team_id", "tag_ids" = EXCLUDED."tag_ids"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "monitoring_item_first_seen"`);
    await queryRunner.query(`DROP TABLE "monitoring_signal_client_overrides"`);
    await queryRunner.query(`DROP TABLE "monitoring_signal_rules"`);
    await queryRunner.query(`DELETE FROM "monitoring_source_settings" WHERE "source" = 'NETWORK'`);
  }
}
