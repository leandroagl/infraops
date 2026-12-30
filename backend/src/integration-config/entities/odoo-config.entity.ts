import { Check, Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('odoo_config')
// Una sola fila de configuración (id = 1).
@Check('CK_odoo_config_single', '"id" = 1')
export class OdooConfig {
  @PrimaryColumn({ type: 'int', default: 1 })
  id: number = 1;

  @Column({ type: 'varchar', nullable: true })
  url: string | null = null;

  @Column({ type: 'varchar', nullable: true })
  db: string | null = null;

  @Column({ type: 'varchar', nullable: true })
  username: string | null = null;

  @Column({ name: 'api_key', type: 'varchar', nullable: true })
  apiKey: string | null = null;

  @Column({ name: 'helpdesk_team_id', type: 'int', nullable: true })
  helpdeskTeamId: number | null = null;

  @Column({ name: 'support_helpdesk_team_id', type: 'int', nullable: true })
  supportHelpdeskTeamId: number | null = null;

  @Column({ name: 'stage_in_progress_name', type: 'varchar', nullable: true })
  stageInProgressName: string | null = null;

  @Column({ name: 'stage_not_done_name', type: 'varchar', nullable: true })
  stageNotDoneName: string | null = null;

  @Column({ name: 'stage_done_name', type: 'varchar', nullable: true })
  stageDoneName: string | null = null;

  // Nombre del stage "resuelto" del equipo de Soporte en Odoo (ej. "Solved"). Distinto de
  // stageDoneName ("Hecho"), que es el del equipo de Mantenimientos. Lo usa el dashboard.
  @Column({ name: 'support_stage_done_name', type: 'varchar', nullable: true })
  supportStageDoneName: string | null = null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @Column({ name: 'updated_by', type: 'varchar', nullable: true })
  updatedBy: string | null = null;
}
