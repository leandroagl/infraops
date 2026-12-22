import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../users/user.entity';
import { AuditAction, AuditResult } from './audit-action.enum';

@Entity('audit_logs')
@Index('IDX_audit_logs_action_created_at', ['action', 'createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // SET NULL: borrar un usuario no borra su rastro (queda el email).
  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_audit_logs_user' })
  user?: User | null;

  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 40 })
  action: AuditAction;

  @Column({ type: 'varchar', length: 20 })
  result: AuditResult;

  @Index('IDX_audit_logs_ip')
  @Column({ type: 'varchar', length: 64 })
  ip: string;

  // Contexto del evento (ids, nombres de campo). Nunca contraseñas, secretos ni valores de config.
  @Column({ type: 'jsonb', nullable: true })
  detail: Record<string, unknown> | null;

  @Index('IDX_audit_logs_created_at')
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
