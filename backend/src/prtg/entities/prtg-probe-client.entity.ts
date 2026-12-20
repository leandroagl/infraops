import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('prtg_probe_clients')
export class PrtgProbeClient {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'probe_objid', type: 'int', unique: true })
  probeObjid: number;

  @Column({ name: 'probe_name', type: 'varchar' })
  probeName: string;

  @Column({ name: 'client_id', type: 'uuid' })
  clientId: string;

  @Column({ name: 'auto_ticket', type: 'boolean', default: false })
  autoTicket: boolean;

  @Column({ name: 'auto_ticket_since', type: 'timestamptz', nullable: true })
  autoTicketSince: Date | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;
}
