import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Primera vez que un ítem activo de monitoreo fue visto; base del auto-ticket (solo ítems nuevos). */
@Entity('monitoring_item_first_seen')
export class MonitoringItemFirstSeen {
  @PrimaryColumn({ name: 'item_id', type: 'varchar' })
  itemId: string;

  @Column({ name: 'first_seen_at', type: 'timestamptz', default: () => 'now()' })
  firstSeenAt: Date;

  @Column({ name: 'auto_ticketed_at', type: 'timestamptz', nullable: true, default: null })
  autoTicketedAt: Date | null;
}
