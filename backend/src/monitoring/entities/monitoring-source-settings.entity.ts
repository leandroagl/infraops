import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { MonitoringSource } from '../dto/monitoring-item.dto';

// Ruta del ticket por fuente (equipo + tags de Odoo). Una fila por fuente.
@Entity('monitoring_source_settings')
export class MonitoringSourceSettings {
  @PrimaryColumn({ type: 'varchar' })
  source: MonitoringSource;

  @Column({ name: 'helpdesk_team_id', type: 'int', nullable: true })
  helpdeskTeamId: number | null = null;

  @Column({ name: 'tag_ids', type: 'int', array: true, default: () => 'ARRAY[]::int[]' })
  tagIds: number[] = [];

  /** Último sync exitoso de first-seen de la fuente (ventana de protección del backlog). */
  @Column({ name: 'last_synced_at', type: 'timestamptz', nullable: true })
  lastSyncedAt: Date | null = null;
}
