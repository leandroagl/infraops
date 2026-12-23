import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('unifi_tickets')
@Unique('unifi_tickets_alert_id_key', ['alertId'])
export class UnifiTicket {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'alert_id', type: 'varchar' })
  alertId: string;

  @Column({ name: 'site_id', type: 'varchar' })
  siteId: string;

  @Column({ name: 'client_id', type: 'uuid' })
  clientId: string;

  @Column({ name: 'odoo_ticket_id', type: 'int' })
  odooTicketId: number;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;

  /** El ticket se cerró en Odoo (null = abierto). Una fila cerrada no da ticket al ítem ni recibe notas. */
  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  /** Se escribió la nota "Recuperado" (null = la alerta sigue en curso o volvió a caer). */
  @Column({ name: 'recovered_at', type: 'timestamptz', nullable: true })
  recoveredAt: Date | null;

  /** "<título> · <site> · <dispositivo>" al vincular: nombres de UniFi para la nota de recuperado. */
  @Column({ type: 'varchar', nullable: true })
  label: string | null;
}
