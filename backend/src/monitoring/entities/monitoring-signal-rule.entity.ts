import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';
import { numericTransformer } from '../../deviation-rules/deviation-rule.entity';

/**
 * Config editable de una señal de Backups/Red. Sin fila: señal activa, sin ticket automático
 * y umbral default del registry.
 */
@Entity('monitoring_signal_rules')
@Unique('UQ_monitoring_signal_rules_key', ['signalKey'])
export class MonitoringSignalRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'signal_key' })
  signalKey: string;

  @Column({ default: true })
  enabled: boolean;

  @Column({ name: 'auto_ticket', default: false })
  autoTicket: boolean;

  @Column({
    name: 'threshold_number',
    type: 'numeric',
    nullable: true,
    default: null,
    transformer: numericTransformer,
  })
  thresholdNumber: number | null;

  @Column({ name: 'ticket_title', type: 'text', nullable: true, default: null })
  ticketTitle: string | null;

  @Column({ name: 'ticket_description', type: 'text', nullable: true, default: null })
  ticketDescription: string | null;

  /** Momento en que autoTicket pasó a true; el cron ignora ítems vistos antes. */
  @Column({ name: 'auto_ticket_since', type: 'timestamptz', nullable: true, default: null })
  autoTicketSince: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
