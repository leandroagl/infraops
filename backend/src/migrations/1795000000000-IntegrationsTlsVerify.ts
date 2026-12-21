import { MigrationInterface, QueryRunner } from 'typeorm';

// Verificación TLS configurable en InfraDoc y JetBackup (como PRTG). Arranca en false = acepta
// certificados autofirmados, el comportamiento que tenían: se activa desde Admin → Integraciones.
export class IntegrationsTlsVerify1795000000000 implements MigrationInterface {
  name = 'IntegrationsTlsVerify1795000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "infradoc_config" ADD "reject_unauthorized" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "jetbackup_config" ADD "reject_unauthorized" boolean NOT NULL DEFAULT false`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "jetbackup_config" DROP COLUMN "reject_unauthorized"`);
    await queryRunner.query(`ALTER TABLE "infradoc_config" DROP COLUMN "reject_unauthorized"`);
  }
}
