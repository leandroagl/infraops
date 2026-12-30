import { MigrationInterface, QueryRunner } from 'typeorm';
import { DEVIATION_TASK_TYPE_LABELS } from '../deviation-rules/deviation-ticket-defaults';
import { getDeviationSignals } from '../maintenance-logs/deviation-signals/deviation-signals.registry';
import { TaskType } from '../tasks/task-type.enum';

// Registro de tickets que InfraOps abre en Odoo (Admin → Auditoría → Tickets Odoo).
// Vuelca el historial de las tablas que ya guardaban el ticket, con datos parciales:
// sin trigger ni usuario (no se guardaban) y sin separar Ciclo de Tarea (todo va como TASK).
export class OdooTicketLog1794400000000 implements MigrationInterface {
  name = 'OdooTicketLog1794400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "odoo_ticket_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "odoo_ticket_id" integer NOT NULL,
        "source" character varying(20) NOT NULL,
        "trigger" character varying(10),
        "user_id" uuid,
        "client_id" uuid,
        "title" text,
        "source_ref" character varying,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_odoo_ticket_log" PRIMARY KEY ("id"),
        CONSTRAINT "FK_odoo_ticket_log_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_odoo_ticket_log_client" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(`CREATE INDEX "IDX_odoo_ticket_log_created_at" ON "odoo_ticket_log" ("created_at")`);
    await queryRunner.query(`CREATE INDEX "IDX_odoo_ticket_log_source" ON "odoo_ticket_log" ("source")`);
    await queryRunner.query(`CREATE INDEX "IDX_odoo_ticket_log_client" ON "odoo_ticket_log" ("client_id")`);

    // Tareas con ticket (los EXPIRATION_CONTROL salen de expiration_tickets). Título = nombre del ticket en Odoo.
    await queryRunner.query(`
      INSERT INTO "odoo_ticket_log" ("odoo_ticket_id", "source", "client_id", "title", "source_ref", "created_at")
      SELECT t."odoo_ticket_id", 'TASK', t."client_id",
        CASE t."type"::text
          WHEN 'SERVER_HOST_MAINTENANCE'    THEN 'Mantenimiento de hosts VMware/BMC'
          WHEN 'WINDOWS_DOMAIN_MAINTENANCE' THEN 'Mantenimiento de servidores y dominio Windows'
          WHEN 'ROUTER_MAINTENANCE'         THEN 'Mantenimiento de router y firewall'
          WHEN 'QNAP_MAINTENANCE'           THEN 'Mantenimiento repositorio de backups QNAP/NAS'
          WHEN 'VEEAM_BACKUP'               THEN 'Mantenimiento de backups Veeam'
          WHEN 'TERMINAL_MAINTENANCE'       THEN 'Mantenimiento de terminales'
          WHEN 'SITE_VISIT'                 THEN 'Visita técnica presencial'
          WHEN 'AV_CONTROL'                 THEN 'Control de antivirus'
          WHEN 'UPS_CONTROL'                THEN 'Control de UPS'
          WHEN 'ENDPOINT_INVENTORY'         THEN 'Inventario de endpoints'
          ELSE t."type"::text
        END,
        t."id"::text, t."createdAt"::timestamptz
      FROM "tasks" t
      WHERE t."odoo_ticket_id" IS NOT NULL AND t."type"::text <> 'EXPIRATION_CONTROL'`);

    // Desvíos confirmados: título provisorio = clave de la señal; abajo se reemplaza por "[Tipo] Etiqueta"
    // (la plantilla guardada tiene variables sin resolver y el valor detectado ya no importa).
    // Confirmar es siempre manual y quien confirma (resolved_by_user_id) es quien abrió el ticket;
    // el JOIN a users descarta usuarios ya borrados.
    await queryRunner.query(`
      INSERT INTO "odoo_ticket_log"
        ("odoo_ticket_id", "source", "trigger", "user_id", "client_id", "title", "source_ref", "created_at")
      SELECT d."odoo_ticket_id", 'DEVIATION', 'MANUAL', u."id", t."client_id", d."signal_key", d."task_id"::text,
        COALESCE(d."resolved_at", d."detected_at")
      FROM "maintenance_deviations" d
      JOIN "tasks" t ON t."id" = d."task_id"
      LEFT JOIN "users" u ON u."id" = d."resolved_by_user_id"
      WHERE d."odoo_ticket_id" IS NOT NULL`);

    const signals = (await queryRunner.query(
      `SELECT DISTINCT d."task_type"::text AS task_type, d."signal_key"
       FROM "maintenance_deviations" d WHERE d."odoo_ticket_id" IS NOT NULL`,
    )) as { task_type: string; signal_key: string }[];
    for (const { task_type, signal_key } of signals) {
      const type = task_type as TaskType;
      const label = getDeviationSignals(type).find((sig) => sig.key === signal_key)?.label ?? signal_key;
      const typeLabel = DEVIATION_TASK_TYPE_LABELS[type];
      await queryRunner.query(
        `UPDATE "odoo_ticket_log" tl SET "title" = $1
         FROM "maintenance_deviations" d
         WHERE tl."source" = 'DEVIATION' AND tl."odoo_ticket_id" = d."odoo_ticket_id"
           AND d."task_type"::text = $2 AND d."signal_key" = $3`,
        [typeLabel ? `[${typeLabel}] ${label}` : label, task_type, signal_key],
      );
    }

    // Backups (Monitoreo): no se guardaba el título.
    await queryRunner.query(`
      INSERT INTO "odoo_ticket_log" ("odoo_ticket_id", "source", "client_id", "source_ref", "created_at")
      SELECT m."odoo_ticket_id", 'BACKUP', m."client_id", m."item_id", m."created_at"
      FROM "monitoring_tickets" m`);

    // Red (UniFi): no se guardaba el título; ref con el id de ítem de Monitoreo.
    await queryRunner.query(`
      INSERT INTO "odoo_ticket_log" ("odoo_ticket_id", "source", "client_id", "source_ref", "created_at")
      SELECT u."odoo_ticket_id", 'NETWORK', u."client_id", 'NETWORK:' || u."alert_id", u."created_at"
      FROM "unifi_tickets" u`);

    // Vencimientos: ref = tarea EXPIRATION_CONTROL creada con el ticket.
    await queryRunner.query(`
      INSERT INTO "odoo_ticket_log" ("odoo_ticket_id", "source", "client_id", "title", "source_ref", "created_at")
      SELECT e."odooTicketId", 'EXPIRATION', e."clientId",
        CASE e."type"
          WHEN 'asset_warranty' THEN 'Vencimiento de garantía'
          WHEN 'certificate'    THEN 'Vencimiento de certificado'
          WHEN 'domain'         THEN 'Vencimiento de dominio'
          WHEN 'software'       THEN 'Vencimiento de licencia'
          WHEN 'service_review' THEN 'Revisión de servicio'
          ELSE e."type"
        END,
        e."task_id"::text, e."createdAt"
      FROM "expiration_tickets" e
      WHERE e."odooTicketId" IS NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "odoo_ticket_log"`);
  }
}
