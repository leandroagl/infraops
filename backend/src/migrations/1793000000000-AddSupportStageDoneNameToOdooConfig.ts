import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSupportStageDoneNameToOdooConfig1793000000000 implements MigrationInterface {
  name = 'AddSupportStageDoneNameToOdooConfig1793000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "odoo_config" ADD COLUMN "support_stage_done_name" varchar`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "odoo_config" DROP COLUMN "support_stage_done_name"`);
  }
}
