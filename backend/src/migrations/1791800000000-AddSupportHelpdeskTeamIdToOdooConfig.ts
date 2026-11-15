import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSupportHelpdeskTeamIdToOdooConfig1791800000000 implements MigrationInterface {
  name = 'AddSupportHelpdeskTeamIdToOdooConfig1791800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "odoo_config" ADD COLUMN "support_helpdesk_team_id" integer`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "odoo_config" DROP COLUMN "support_helpdesk_team_id"`);
  }
}
