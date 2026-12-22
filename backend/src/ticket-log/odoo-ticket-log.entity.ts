import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Client } from '../clients/client.entity';
import { User } from '../users/user.entity';

/** Desde dónde InfraOps abrió el ticket. CYCLE = generación del ciclo mensual (un ticket por tarea). */
export type TicketLogSource = 'TASK' | 'CYCLE' | 'DEVIATION' | 'BACKUP' | 'NETWORK' | 'EXPIRATION' | 'PRTG';

/** Quién lo disparó: una persona (MANUAL) o un cron (AUTO). */
export type TicketLogTrigger = 'MANUAL' | 'AUTO';

// Registro de cada ticket que InfraOps abre en Odoo (Admin → Auditoría → Tickets Odoo).
// Solo origen, quién y cuándo: el estado del ticket se ve en Odoo. Sin purga.
@Entity('odoo_ticket_log')
export class OdooTicketLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'odoo_ticket_id', type: 'int' })
  odooTicketId: number;

  @Index('IDX_odoo_ticket_log_source')
  @Column({ type: 'varchar', length: 20 })
  source: TicketLogSource;

  // null = fila migrada del historial, sin dato de cómo se abrió.
  @Column({ type: 'varchar', length: 10, nullable: true })
  trigger: TicketLogTrigger | null;

  // SET NULL: borrar un usuario no borra el registro del ticket.
  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_odoo_ticket_log_user' })
  user?: User | null;

  @Index('IDX_odoo_ticket_log_client')
  @Column({ name: 'client_id', type: 'uuid', nullable: true })
  clientId: string | null;

  @ManyToOne(() => Client, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'client_id', foreignKeyConstraintName: 'FK_odoo_ticket_log_client' })
  client?: Client | null;

  @Column({ type: 'text', nullable: true })
  title: string | null;

  // Id del origen para navegar: taskId (TASK/CYCLE/DEVIATION/EXPIRATION) o itemId de Monitoreo (BACKUP/NETWORK).
  @Column({ name: 'source_ref', type: 'varchar', nullable: true })
  sourceRef: string | null;

  @Index('IDX_odoo_ticket_log_created_at')
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
