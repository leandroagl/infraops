import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { TaskType } from '../tasks/task-type.enum';

/** Config de reglas de desvío compartida por todas las señales de un tipo de tarea. */
@Entity('deviation_type_settings')
export class DeviationTypeSettings {
  @PrimaryColumn({ type: 'enum', enum: TaskType, enumName: 'tasks_type_enum', name: 'task_type' })
  taskType: TaskType;

  @Column({ name: 'tag_ids', type: 'int', array: true, default: [] })
  tagIds: number[];

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
