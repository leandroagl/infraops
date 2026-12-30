import { MigrationInterface, QueryRunner } from 'typeorm';

// Mapeo probe PRTG -> cliente y sensores silenciados (fuente PRTG de Monitoreo).
export class PrtgProbesAndMutes1794700000000 implements MigrationInterface {
  name = 'PrtgProbesAndMutes1794700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "prtg_probe_clients" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "probe_objid" integer NOT NULL,
        "probe_name" character varying NOT NULL,
        "client_id" uuid NOT NULL,
        "auto_ticket" boolean NOT NULL DEFAULT false,
        "auto_ticket_since" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_prtg_probe_clients" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_prtg_probe_clients_probe_objid" UNIQUE ("probe_objid"),
        CONSTRAINT "FK_prtg_probe_clients_client" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(`
      CREATE TABLE "prtg_muted_sensors" (
        "sensor_objid" integer NOT NULL,
        "sensor_name" character varying NOT NULL,
        "device_name" character varying NOT NULL,
        "reason" character varying,
        "muted_by" uuid NOT NULL,
        "muted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_prtg_muted_sensors" PRIMARY KEY ("sensor_objid")
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "prtg_muted_sensors"`);
    await queryRunner.query(`DROP TABLE "prtg_probe_clients"`);
  }
}
