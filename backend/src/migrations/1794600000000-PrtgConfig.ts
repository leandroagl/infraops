import { MigrationInterface, QueryRunner } from 'typeorm';

export class PrtgConfig1794600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE prtg_config (
        id INT PRIMARY KEY DEFAULT 1,
        url VARCHAR,
        api_token VARCHAR,
        reject_unauthorized BOOLEAN NOT NULL DEFAULT false,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_by VARCHAR
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS prtg_config`);
  }
}
