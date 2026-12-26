import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Technician } from '../technicians/technician.entity';
import { User } from '../users/user.entity';
import { TaskStatus } from './task-status.enum';
import { Task } from './task.entity';

export type TaskHistoryKind = 'STATUS' | 'TECHNICIAN';

// Una fila por cambio de estado o de técnico de una tarea: base para medir inicio, demora y reasignaciones.
// El técnico inicial no se registra: es el "from" del primer cambio, o el actual si nunca se reasignó.
@Entity('task_history')
export class TaskHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_task_history_task_id')
  @Column({ name: 'task_id', type: 'uuid' })
  taskId: string;

  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id', foreignKeyConstraintName: 'FK_task_history_task' })
  task?: Task;

  @Column({ type: 'varchar', length: 10 })
  kind: TaskHistoryKind;

  @Column({ name: 'from_status', type: 'varchar', length: 20, nullable: true })
  fromStatus: TaskStatus | null;

  @Column({ name: 'to_status', type: 'varchar', length: 20, nullable: true })
  toStatus: TaskStatus | null;

  // Sin ON DELETE: un técnico con historial no se elimina, se desactiva (UsersService.remove).
  @Column({ name: 'from_technician_id', type: 'uuid', nullable: true })
  fromTechnicianId: string | null;

  @ManyToOne(() => Technician, { nullable: true })
  @JoinColumn({ name: 'from_technician_id', foreignKeyConstraintName: 'FK_task_history_from_technician' })
  fromTechnician?: Technician | null;

  @Column({ name: 'to_technician_id', type: 'uuid', nullable: true })
  toTechnicianId: string | null;

  @ManyToOne(() => Technician, { nullable: true })
  @JoinColumn({ name: 'to_technician_id', foreignKeyConstraintName: 'FK_task_history_to_technician' })
  toTechnician?: Technician | null;

  // null = automático (cierre de fin de mes) o usuario eliminado.
  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_task_history_user' })
  user?: User | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
