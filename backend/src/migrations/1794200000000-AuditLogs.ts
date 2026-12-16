import { MigrationInterface, QueryRunner } from 'typeorm';

// Registro de auditoría: logins, logout, cambios de contraseña, ABM de usuarios y cambios de integraciones.
export class AuditLogs1794200000000 implements MigrationInterface {
  name = 'AuditLogs1794200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid,
        "email" character varying,
        "action" character varying(40) NOT NULL,
        "result" character varying(20) NOT NULL,
        "ip" character varying(64) NOT NULL,
        "detail" jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_logs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_audit_logs_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(`CREATE INDEX "IDX_audit_logs_created_at" ON "audit_logs" ("created_at")`);
    await queryRunner.query(`CREATE INDEX "IDX_audit_logs_action_created_at" ON "audit_logs" ("action", "created_at")`);
    await queryRunner.query(`CREATE INDEX "IDX_audit_logs_ip" ON "audit_logs" ("ip")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_logs"`);
  }
}
