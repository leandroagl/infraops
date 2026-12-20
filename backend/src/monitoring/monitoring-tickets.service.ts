import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Like, Repository } from 'typeorm';
import { MonitoringTicket } from './entities/monitoring-ticket.entity';
import type { MonitoringItemDto, PrtgTicketLabel } from './dto/monitoring-item.dto';

@Injectable()
export class MonitoringTicketsService {
  constructor(
    @InjectRepository(MonitoringTicket)
    private readonly repo: Repository<MonitoringTicket>,
  ) {}

  /**
   * Adjunta el ticket abierto a cada ítem. Con `readOk` (la lectura de la fuente salió bien),
   * resuelve las filas abiertas cuyo ítem ya no aparece. Con lectura fallida no resuelve nada:
   * un Veeam caído no debe cerrar tickets. Las filas de clientes en `unreadableClientIds`
   * (cliente no legible en esta lectura) tampoco se resuelven.
   */
  async attachOpenTickets(
    items: MonitoringItemDto[],
    readOk: boolean,
    unreadableClientIds: ReadonlySet<string> = new Set(),
    /** Lectura de un solo cliente: solo se pueden dar por resueltos los tickets de ese cliente. */
    onlyClientId?: string,
  ): Promise<MonitoringItemDto[]> {
    // Solo filas BACKUP:: las de otras fuentes (PRTG) las resuelve su propia fuente, no una lectura de Backups.
    const open = await this.repo.find({ where: { resolvedAt: IsNull(), itemId: Like('BACKUP:%') } });
    const byItemId = new Map(open.map((r) => [r.itemId, r]));

    if (readOk) {
      const present = new Set(items.map((i) => i.id));
      const goneIds = open
        .filter((r) => onlyClientId === undefined || r.clientId === onlyClientId)
        .filter((r) => !present.has(r.itemId) && !unreadableClientIds.has(r.clientId))
        .map((r) => r.id);
      if (goneIds.length > 0) {
        await this.repo.update({ id: In(goneIds) }, { resolvedAt: new Date() });
      }
    }

    return items.map((item) => {
      const row = byItemId.get(item.id);
      return row ? { ...item, odooTicketId: row.odooTicketId } : { ...item };
    });
  }

  findOpen(itemId: string): Promise<MonitoringTicket | null> {
    return this.repo.findOne({ where: { itemId, resolvedAt: IsNull() } });
  }

  save(itemId: string, clientId: string, odooTicketId: number): Promise<MonitoringTicket> {
    return this.repo.save({ itemId, clientId, odooTicketId });
  }

  findOpenByPrefix(prefix: string): Promise<MonitoringTicket[]> {
    return this.repo.find({ where: { resolvedAt: IsNull(), itemId: Like(`${prefix}%`) } });
  }

  /** Ticket PRTG: guarda además la etiqueta para mostrarlo sin releer PRTG. */
  saveCovering(
    itemId: string, clientId: string, odooTicketId: number, label: PrtgTicketLabel,
  ): Promise<MonitoringTicket> {
    return this.repo.save({ itemId, clientId, odooTicketId, label });
  }

  async setRecovered(ids: string[], at: Date | null): Promise<void> {
    if (ids.length === 0) return;
    await this.repo.update({ id: In(ids) }, { recoveredAt: at });
  }

  async updateLabel(id: string, label: PrtgTicketLabel): Promise<void> {
    await this.repo.update({ id }, { label });
  }

  /** Marca resueltas las filas abiertas de esos tickets de Odoo (ya cerrados allá). */
  async resolveByOdooTicket(odooTicketIds: number[], at: Date): Promise<void> {
    if (odooTicketIds.length === 0) return;
    await this.repo.update({ odooTicketId: In(odooTicketIds), resolvedAt: IsNull() }, { resolvedAt: at });
  }
}
