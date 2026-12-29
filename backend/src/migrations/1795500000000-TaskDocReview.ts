import { MigrationInterface, QueryRunner } from 'typeorm';

// Ficha mensual del técnico (Equipo): documentación que faltaba al empezar y motivos del cierre.
export class TaskDocReview1795500000000 implements MigrationInterface {
  name = 'TaskDocReview1795500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tasks" ADD "doc_gap_start" integer`);
    await queryRunner.query(`ALTER TABLE "tasks" ADD "doc_gap_reason" text`);
    await queryRunner.query(`ALTER TABLE "tasks" ADD "not_done_reason" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "not_done_reason"`);
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "doc_gap_reason"`);
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "doc_gap_start"`);
  }
}
