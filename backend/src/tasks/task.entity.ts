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
import { Technician } from '../technicians/technician.entity';
import { TaskStatus } from './task-status.enum';
import { TaskType } from './task-type.enum';

@Entity('tasks')
export class Task {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_tasks_client_id')
  @Column({ name: 'client_id', type: 'uuid' })
  clientId: string;

  @ManyToOne(() => Client)
  @JoinColumn({ name: 'client_id' })
  client: Client;

  @Index('IDX_tasks_technician_id')
  @Column({ name: 'technician_id', type: 'uuid', nullable: true })
  technicianId: string | null;

  @ManyToOne(() => Technician, { nullable: true })
  @JoinColumn({ name: 'technician_id' })
  technician: Technician | null;

  // Sin enumName a propósito: el nombre por defecto ya es "tasks_type_enum" (el que comparten las demás tablas
  // con enumName explícito); declararlo hace que migration:generate vea drift.
  @Column({ type: 'enum', enum: TaskType })
  type: TaskType;

  @Column({ type: 'enum', enum: TaskStatus, default: TaskStatus.PENDING })
  status: TaskStatus;

  @Column({ type: 'date' })
  scheduledDate: string;

  @Column({ type: 'timestamptz', nullable: true, default: null })
  completedDate: Date | null;

  @Column({
    name: 'odoo_ticket_id',
    type: 'int',
    nullable: true,
    default: null,
  })
  odooTicketId: number | null;

  @Column({ name: 'expiration_type', type: 'varchar', nullable: true, default: null })
  expirationType: string | null;

  // Faltantes de documentación InfraDoc del último log de servidores. NULL = sin control de doc.
  @Column({ name: 'doc_gap_count', type: 'int', nullable: true, default: null })
  docGapCount: number | null;

  // Máximo de faltantes visto con la tarea abierta ("había para documentar"). NULL = sin dato.
  @Column({ name: 'doc_gap_start', type: 'int', nullable: true, default: null })
  docGapStart: number | null;

  // Motivos del cierre: solo los lee la ficha de Equipo, no viajan en GET /tasks (select: false).
  @Column({ name: 'doc_gap_reason', type: 'text', nullable: true, default: null, select: false })
  docGapReason?: string | null;

  @Column({ name: 'not_done_reason', type: 'text', nullable: true, default: null, select: false })
  notDoneReason?: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
