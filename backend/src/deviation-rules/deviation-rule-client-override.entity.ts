import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Client } from '../clients/client.entity';
import { TaskType } from '../tasks/task-type.enum';
import { numericTransformer } from './deviation-rule.entity';

/** Excepción de una señal para un cliente: otro umbral o "no aplicar" (enabled = false). */
@Entity('deviation_rule_client_overrides')
@Unique('UQ_deviation_overrides_task_signal_client', ['taskType', 'signalKey', 'clientId'])
export class DeviationRuleClientOverride {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: TaskType, enumName: 'tasks_type_enum', name: 'task_type' })
  taskType: TaskType;

  @Column({ name: 'signal_key' })
  signalKey: string;

  @Column({ name: 'client_id', type: 'uuid' })
  clientId: string;

  @ManyToOne(() => Client, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'client_id', foreignKeyConstraintName: 'FK_deviation_overrides_client' })
  client?: Client;

  @Column({ default: true })
  enabled: boolean;

  @Column({
    name: 'threshold_number',
    type: 'numeric',
    nullable: true,
    default: null,
    transformer: numericTransformer,
  })
  thresholdNumber: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
