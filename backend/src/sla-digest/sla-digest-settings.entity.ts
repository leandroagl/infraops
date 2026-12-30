import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Config del resumen diario de vencimientos SLA (una sola fila, id = 1). */
@Entity('sla_digest_settings')
export class SlaDigestSettings {
  @PrimaryColumn({ type: 'int' })
  id: number;

  @Column({ default: true })
  enabled: boolean;

  /** HH:MM hora local AR, minutos 00 o 30. */
  @Column({ name: 'send_time', type: 'varchar', length: 5, default: '09:00' })
  sendTime: string;

  /** ISO: 1=lunes … 7=domingo. */
  @Column({ type: 'int', array: true, default: '{1,2,3,4,5}' })
  weekdays: number[];

  @Column({ name: 'team_ids', type: 'int', array: true, default: '{}' })
  teamIds: number[];

  /** true una vez cargados los equipos por defecto: una lista vacía a propósito no se vuelve a llenar. */
  @Column({ name: 'teams_initialized', default: false })
  teamsInitialized: boolean;

  /** Día local AR del último envío programado. */
  @Column({ name: 'last_sent_on', type: 'date', nullable: true, default: null })
  lastSentOn: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
