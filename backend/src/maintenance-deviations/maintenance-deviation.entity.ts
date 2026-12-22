import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../users/user.entity';
import { DeviationRule } from '../deviation-rules/deviation-rule.entity';
import { Task } from '../tasks/task.entity';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { TaskType } from '../tasks/task-type.enum';
import { DeviationOperator } from '../deviation-rules/deviation-operator.enum';
import { MaintenanceDeviationStatus } from './maintenance-deviation-status.enum';

const numericTransformer = {
  to: (v: number | null) => v,
  from: (v: string | null) => (v === null ? null : parseFloat(v)),
};

@Entity('maintenance_deviations')
@Unique('UQ_maintenance_deviations_log_signal', ['logId', 'signalKey'])
export class MaintenanceDeviation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ForeignKey(() => MaintenanceLog, { name: 'FK_maintenance_deviations_log', onDelete: 'CASCADE' })

  @Column({ name: 'log_id', type: 'uuid' })
  logId: string;

  @ForeignKey(() => Task, { name: 'FK_maintenance_deviations_task', onDelete: 'CASCADE' })

  @Column({ name: 'task_id', type: 'uuid' })
  taskId: string;

  @ForeignKey(() => DeviationRule, { name: 'FK_maintenance_deviations_rule', onDelete: 'SET NULL' })

  @Column({ name: 'rule_id', type: 'uuid', nullable: true, default: null })
  ruleId: string | null;

  @Column({ type: 'enum', enum: TaskType, enumName: 'tasks_type_enum', name: 'task_type' })
  taskType: TaskType;

  @Column({ name: 'signal_key' })
  signalKey: string;

  @Column({ type: 'enum', enum: DeviationOperator, enumName: 'deviation_rules_operator_enum' })
  operator: DeviationOperator;

  @Column({
    name: 'threshold_number',
    type: 'numeric',
    nullable: true,
    default: null,
    transformer: numericTransformer,
  })
  thresholdNumber: number | null;

  @Column({ name: 'threshold_boolean', type: 'boolean', nullable: true, default: null })
  thresholdBoolean: boolean | null;

  @Column({
    name: 'detected_value_number',
    type: 'numeric',
    nullable: true,
    default: null,
    transformer: numericTransformer,
  })
  detectedValueNumber: number | null;

  @Column({ name: 'detected_value_boolean', type: 'boolean', nullable: true, default: null })
  detectedValueBoolean: boolean | null;

  @Column({ name: 'helpdesk_team_id', type: 'int', nullable: true, default: null })
  helpdeskTeamId: number | null;

  @Column({ name: 'tag_ids', type: 'int', array: true, default: [] })
  tagIds: number[];

  @Column({ name: 'ticket_title', type: 'text', nullable: true, default: null })
  ticketTitle: string | null;

  @Column({ name: 'ticket_description', type: 'text', nullable: true, default: null })
  ticketDescription: string | null;

  @Column({
    type: 'enum',
    enum: MaintenanceDeviationStatus,
    default: MaintenanceDeviationStatus.PENDING,
  })
  status: MaintenanceDeviationStatus;

  @CreateDateColumn({ name: 'detected_at', type: 'timestamptz' })
  detectedAt: Date;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true, default: null })
  resolvedAt: Date | null;

  @ForeignKey(() => User, { name: 'FK_maintenance_deviations_resolved_by', onDelete: 'SET NULL' })

  @Column({ name: 'resolved_by_user_id', type: 'uuid', nullable: true, default: null })
  resolvedByUserId: string | null;

  @Column({ name: 'odoo_ticket_id', type: 'int', nullable: true, default: null })
  odooTicketId: number | null;
}
