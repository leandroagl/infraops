import { MigrationInterface, QueryRunner } from 'typeorm';

// La rotación automática de técnicos se quitó sin haberse usado: la tabla solo guardaba su configuración.
export class DropRotationConfig1795400000000 implements MigrationInterface {
  name = 'DropRotationConfig1795400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "rotation_config"`);
    await queryRunner.query(`DROP TYPE "public"."rotation_config_frequency_enum"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."rotation_config_frequency_enum" AS ENUM(
        'EVERY_GENERATION', 'EVERY_TWO_GENERATIONS'
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "rotation_config" (
        "id"                              uuid NOT NULL DEFAULT uuid_generate_v4(),
        "is_active"                       boolean NOT NULL DEFAULT false,
        "frequency"                       "public"."rotation_config_frequency_enum"
                                          NOT NULL DEFAULT 'EVERY_GENERATION',
        "generations_since_last_rotation" integer NOT NULL DEFAULT 0,
        "updated_at"                      TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_rotation_config" PRIMARY KEY ("id")
      )
    `);
  }
}
