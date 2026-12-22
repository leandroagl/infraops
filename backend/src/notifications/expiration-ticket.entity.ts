import { Column, Entity, ForeignKey, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Task } from '../tasks/task.entity';
import { Client } from '../clients/client.entity';
import type { ExpirationType } from './dto/expiration-item.dto';

@Entity('expiration_tickets')
@Unique('UQ_expiration_tickets_source', ['type', 'sourceId', 'expireDate'])
export class ExpirationTicket {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar' })
  type: ExpirationType;

  @Column({ type: 'varchar' })
  sourceId: string;

  @Column({ type: 'date' })
  expireDate: string;

  @ForeignKey(() => Client, { name: 'FK_expiration_tickets_client', onDelete: 'CASCADE' })

  @Column({ type: 'uuid' })
  clientId: string;

  @Column({ type: 'int', nullable: true })
  odooTicketId: number | null;

  @ForeignKey(() => Task, { name: 'FK_expiration_tickets_task_id', onDelete: 'SET NULL' })

  @Column({ name: 'task_id', type: 'uuid', nullable: true, default: null })
  taskId: string | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;
}
