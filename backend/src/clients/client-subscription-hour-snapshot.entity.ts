import { Column, Entity, ForeignKey, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Client } from './client.entity';

const numericTransformer = {
  to: (v: number) => v,
  from: (v: string) => parseFloat(v),
};

@Entity('client_subscription_hour_snapshots')
@Unique('UQ_client_subscription_hour_snapshots_period', ['clientId', 'year', 'month'])
export class ClientSubscriptionHourSnapshot {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ForeignKey(() => Client, { name: 'FK_client_subscription_hour_snapshots_client', onDelete: 'CASCADE' })

  @Column({ type: 'uuid' })
  clientId: string;

  @Column({ type: 'int' })
  year: number;

  @Column({ type: 'int' })
  month: number;

  @Column({ type: 'numeric', default: 0, transformer: numericTransformer })
  contracted: number;

  @Column({ type: 'numeric', default: 0, transformer: numericTransformer })
  delivered: number;

  @Column({ type: 'numeric', default: 0, transformer: numericTransformer })
  available: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  snapshotAt: Date;
}
