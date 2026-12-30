import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UnifiTicket } from './entities/unifi-ticket.entity';
import { OdooService } from '../integrations/odoo/odoo.service';
import { hhmmArt } from '../common/utils/local-time.util';

export interface ActiveNetworkAlert {
  alertId: string;
  ongoing: boolean;
  title: string;
}

/**
 * Ciclo de vida del vínculo alerta UniFi → ticket, al final de cada corrida de Red:
 * ticket cerrado en Odoo → closedAt; alerta que dejó de estar en curso → nota "Recuperado" (y "Volvió a caer" si
 * rebota); fila cerrada cuya alerta ya no está → se borra. Nunca cierra tickets.
 */
@Injectable()
export class UnifiTicketLifecycleService {
  private readonly logger = new Logger(UnifiTicketLifecycleService.name);

  constructor(
    @InjectRepository(UnifiTicket) private readonly repo: Repository<UnifiTicket>,
    private readonly odoo: OdooService,
  ) {}

  /** skipHostIds: hosts que no se pudieron leer en esta corrida; sus filas no se recuperan ni se borran. */
  async sync(active: ActiveNetworkAlert[], now: Date, skipHostIds: string[] = []): Promise<void> {
    const skipped = (r: UnifiTicket): boolean => skipHostIds.some((h) => r.alertId.startsWith(`${h}:`));
    const rows = await this.repo.find();
    const byAlertId = new Map(active.map((a) => [a.alertId, a]));

    const closedNow = await this.closedInOdoo(rows.filter((r) => r.closedAt == null));
    if (closedNow.length) {
      await this.repo.update(closedNow.map((r) => r.id), { closedAt: now });
      for (const r of closedNow) r.closedAt = now;
    }

    const hour = hhmmArt(now);
    // Por ticket: una nota con todas sus líneas, y qué filas marcar si la nota sale.
    const byTicket = new Map<number, { lines: string[]; recovered: string[]; refell: string[] }>();
    const entry = (ticketId: number) => {
      const e = byTicket.get(ticketId) ?? { lines: [], recovered: [], refell: [] };
      byTicket.set(ticketId, e);
      return e;
    };
    // Filas sin etiqueta = previas al cambio: no se les escribe "Recuperado" (sería una nota falsa del día del deploy).
    for (const r of rows.filter((x) => x.closedAt == null && x.label != null && !skipped(x))) {
      const ongoing = byAlertId.get(r.alertId)?.ongoing === true;
      if (!ongoing && r.recoveredAt == null) {
        const e = entry(r.odooTicketId);
        e.lines.push(`Recuperado ${hour} — ${r.label}`);
        e.recovered.push(r.id);
      } else if (ongoing && r.recoveredAt != null) {
        const e = entry(r.odooTicketId);
        e.lines.push(`Volvió a caer ${hour} — ${r.label}`);
        e.refell.push(r.id);
      }
    }
    const recovered: string[] = [];
    const refell: string[] = [];
    for (const [ticketId, e] of byTicket) {
      try {
        await this.odoo.postSystemNote(ticketId, e.lines.join('\n'));
        recovered.push(...e.recovered);
        refell.push(...e.refell);
      } catch (err) {
        // Sin marcar: la nota se reintenta en la próxima corrida.
        this.logger.error(`No se pudo agregar la nota al ticket ${ticketId}: ${(err as Error).message}`);
      }
    }
    if (recovered.length) await this.repo.update(recovered, { recoveredAt: now });
    if (refell.length) await this.repo.update(refell, { recoveredAt: null });

    const stale = rows.filter((r) => r.closedAt != null && !byAlertId.has(r.alertId) && !skipped(r)).map((r) => r.id);
    if (stale.length) await this.repo.delete(stale);
  }

  /** Filas abiertas cuyo ticket Odoo da por cerrado. Odoo no responde → ninguna (se reintenta la próxima corrida). */
  private async closedInOdoo(open: UnifiTicket[]): Promise<UnifiTicket[]> {
    const ids = [...new Set(open.map((r) => r.odooTicketId))];
    if (ids.length === 0) return [];
    try {
      const closed = new Set(await this.odoo.getClosedTicketIds(ids));
      return open.filter((r) => closed.has(r.odooTicketId));
    } catch (err) {
      this.logger.error(`No se pudo consultar el estado de los tickets de red en Odoo: ${(err as Error).message}`);
      return [];
    }
  }
}
