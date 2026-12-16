import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Technician } from '../technicians/technician.entity';
import { UserRole } from './user-role.enum';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ default: '' })
  name: string;

  @Column({ unique: true })
  email: string;

  @Column()
  passwordHash: string;

  @Column({ type: 'enum', enum: UserRole })
  role: UserRole;

  @Column({ default: true })
  mustChangePassword: boolean;

  @Column({ type: 'timestamptz', nullable: true, default: null })
  lastLogoutAt: Date | null;

  @Column({ default: true })
  isActive: boolean;

  // Bloqueo progresivo de login (ver AuthService.login)
  @Column({ name: 'failed_attempts', type: 'int', default: 0 })
  failedAttempts: number;

  @Column({ name: 'locked_until', type: 'timestamptz', nullable: true, default: null })
  lockedUntil: Date | null;

  @Column({ name: 'lock_count', type: 'int', default: 0 })
  lockCount: number;

  @Column({
    name: 'technician_id',
    type: 'uuid',
    nullable: true,
    default: null,
  })
  technicianId: string | null;

  @OneToOne(() => Technician, (technician) => technician.user)
  @JoinColumn({ name: 'technician_id' })
  technician: Technician | null;

  @Column({ name: 'odoo_user_id', type: 'int', nullable: true, default: null })
  odooUserId: number | null;

  @Column({
    name: 'odoo_synced_at',
    type: 'timestamptz',
    nullable: true,
    default: null,
  })
  odooSyncedAt: Date | null;

  @Column({
    name: 'odoo_employee_id',
    type: 'int',
    nullable: true,
    default: null,
  })
  odooEmployeeId: number | null;

  @Column({ name: 'avatar_path', type: 'varchar', nullable: true, default: null })
  avatarPath: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
