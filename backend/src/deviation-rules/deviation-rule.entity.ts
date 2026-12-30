import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { TaskType } from '../tasks/task-type.enum';

export const numericTransformer = {
  to: (v: number | null) => v,
  from: (v: string | null) => (v === null ? null : parseFloat(v)),
};

/**
 * Config editable de una señal del registry. La fila se crea la primera vez que se edita;
 * sin fila, la señal está apagada y usa el umbral default del registry.
 */
@Entity('deviation_rules')
@Unique('UQ_deviation_rules_task_signal', ['taskType', 'signalKey'])
export class DeviationRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: TaskType, enumName: 'tasks_type_enum', name: 'task_type' })
  taskType: TaskType;

  @Column({ name: 'signal_key' })
  signalKey: string;

  @Column({
    name: 'threshold_number',
    type: 'numeric',
    nullable: true,
    default: null,
    transformer: numericTransformer,
  })
  thresholdNumber: number | null;

  @Column({ default: true })
  enabled: boolean;

  @Column({ name: 'ticket_title', type: 'text', nullable: true, default: null })
  ticketTitle: string | null;

  @Column({ name: 'ticket_description', type: 'text', nullable: true, default: null })
  ticketDescription: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
