import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Config de creación automática de tickets por tipo de vencimiento. Sin fila: tipo apagado,
 * umbral default y sin equipo. Solo config: no guarda nada de InfraDoc.
 */
@Entity('expiration_type_settings')
export class ExpirationTypeSetting {
  /** asset_warranty | certificate | domain | software | service_review */
  @PrimaryColumn({ type: 'varchar' })
  type: string;

  @Column({ default: false })
  enabled: boolean;

  /** Días antes del vencimiento: abre el ticket y marca el warning en Monitoreo. */
  @Column({ name: 'days_ahead', type: 'int' })
  daysAhead: number;

  @Column({ name: 'helpdesk_team_id', type: 'int', nullable: true, default: null })
  helpdeskTeamId: number | null;

  @Column({ name: 'tag_ids', type: 'int', array: true, default: '{}' })
  tagIds: number[];

  @Column({ name: 'task_name', type: 'text', nullable: true, default: null })
  taskName: string | null;

  @Column({ name: 'ticket_description', type: 'text', nullable: true, default: null })
  ticketDescription: string | null;

  @Column({ name: 'timesheet_description', type: 'text', nullable: true, default: null })
  timesheetDescription: string | null;

  @Column({ name: 'default_time_minutes', type: 'int', nullable: true, default: null })
  defaultTimeMinutes: number | null;

  /** Momento en que enabled pasó a true; el cron ignora vencimientos que entraron antes a la ventana. */
  @Column({ name: 'auto_ticket_since', type: 'timestamptz', nullable: true, default: null })
  autoTicketSince: Date | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
