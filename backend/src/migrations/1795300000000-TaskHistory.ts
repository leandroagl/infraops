import { MigrationInterface, QueryRunner } from 'typeorm';

/** Historial de cambios de estado y de técnico de cada tarea. Arranca vacío: lo anterior no se guardaba. */
export class TaskHistory1795300000000 implements MigrationInterface {
  name = 'TaskHistory1795300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "task_history" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "task_id" uuid NOT NULL,
        "kind" character varying(10) NOT NULL,
        "from_status" character varying(20),
        "to_status" character varying(20),
        "from_technician_id" uuid,
        "to_technician_id" uuid,
        "user_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_task_history" PRIMARY KEY ("id"),
        CONSTRAINT "FK_task_history_task" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_task_history_from_technician" FOREIGN KEY ("from_technician_id") REFERENCES "technicians"("id"),
        CONSTRAINT "FK_task_history_to_technician" FOREIGN KEY ("to_technician_id") REFERENCES "technicians"("id"),
        CONSTRAINT "FK_task_history_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(`CREATE INDEX "IDX_task_history_task_id" ON "task_history" ("task_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "task_history"`);
  }
}
