import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// Tickets propios abiertos desde Monitoreo (backups). No guarda inventario: solo qué ticket
// se abrió para cada ítem (excepción acotada a la regla 3, igual que expiration_tickets).
@Entity('monitoring_tickets')
@Index('UQ_monitoring_tickets_open_item', ['itemId'], { unique: true, where: '"resolved_at" IS NULL' })
export class MonitoringTicket {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'item_id', type: 'varchar' })
  itemId: string;

  @Column({ name: 'client_id', type: 'uuid' })
  clientId: string;

  @Column({ name: 'odoo_ticket_id', type: 'int' })
  odooTicketId: number;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true, default: null })
  resolvedAt: Date | null;
}
