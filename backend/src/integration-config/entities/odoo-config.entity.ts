import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';

@Entity('odoo_config')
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

  @Column({ name: 'expirations_helpdesk_team_id', type: 'int', nullable: true })
  expirationsHelpdeskTeamId: number | null = null;

  @Column({ name: 'expirations_ticket_days_ahead', type: 'int', nullable: true, default: 30 })
  expirationsTicketDaysAhead: number | null = null;

  @Column({ name: 'expirations_tag_ids', type: 'simple-json', nullable: true })
  expirationsTagIds: number[] | null = null;

  @Column({ name: 'expiration_type_configs', type: 'jsonb', nullable: true })
  expirationsTypeConfigs: Record<string, {
    enabled: boolean;
    helpdeskTeamId: number | null;
    daysAhead: number;
    tagIds: number[];
    taskName?: string | null;
    defaultTimeMinutes?: number | null;
    ticketDescription?: string | null;
    timesheetDescription?: string | null;
  }> | null = null;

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

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @Column({ name: 'updated_by', type: 'varchar', nullable: true })
  updatedBy: string | null = null;
}
