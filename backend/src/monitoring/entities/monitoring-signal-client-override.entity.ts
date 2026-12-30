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
import { Client } from '../../clients/client.entity';
import { numericTransformer } from '../../deviation-rules/deviation-rule.entity';

/** Excepción de una señal de monitoreo para un cliente: otro umbral o "no aplicar" (enabled = false). */
@Entity('monitoring_signal_client_overrides')
@Unique('UQ_monitoring_overrides_signal_client', ['signalKey', 'clientId'])
export class MonitoringSignalClientOverride {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'signal_key' })
  signalKey: string;

  @Column({ name: 'client_id', type: 'uuid' })
  clientId: string;

  @ManyToOne(() => Client, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'client_id', foreignKeyConstraintName: 'FK_monitoring_overrides_client' })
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
