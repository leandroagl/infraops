import { Injectable, Logger } from '@nestjs/common';
import { OdooService } from '../../integrations/odoo/odoo.service';
import type { MonitoringItemDto } from '../dto/monitoring-item.dto';
import type { MonitoringTicket } from '../entities/monitoring-ticket.entity';
import { MonitoringTicketsService } from '../monitoring-tickets.service';
import { isGroupTicket, labelFor, labelTitle, PrtgItem } from './prtg-ticketing.rules';

const TIME_ZONE = 'America/Argentina/Buenos_Aires';

function hhmm(at: Date): string {
  return new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TIME_ZONE })
    .format(at);
}

/**
 * Ciclo de vida de los tickets PRTG con una lectura OK: recuperación, rebote y Warning → Down se anotan en el
 * ticket (una nota por ticket por corrida). Nunca cierra tickets: suelta la fila cuando el ticket se cierra en Odoo.
 */
@Injectable()
export class PrtgLifecycleService {
  private readonly logger = new Logger(PrtgLifecycleService.name);
  /**
   * Cuándo vio este proceso cada alarma por primera vez (para "estuvo en alarma N min"). null = ya estaba activa
   * en la primera corrida tras arrancar (inicio desconocido): se usa la creación del ticket.
   */
  private readonly alarmStart = new Map<string, Date | null>();
  private booted = false;

  constructor(
    private readonly tickets: MonitoringTicketsService,
    private readonly odoo: OdooService,
  ) {}

  /** items: todo lo que PRTG tiene en alarma en esta lectura (incluidos silenciados, reconocidos y clientes inactivos). */
  async process(items: MonitoringItemDto[], now: Date): Promise<void> {
    const present = new Map(items.map((i) => [i.id, i]));
    const absorbed = new Set(items.flatMap((i) => (i.detail.kind === 'PRTG' ? i.detail.absorbedItemIds : [])));
    for (const id of present.keys()) {
      if (!this.alarmStart.has(id)) this.alarmStart.set(id, this.booted ? now : null);
    }

    const rows = (await this.tickets.findOpenByPrefix('PRTG:')).filter((r) => !isGroupTicket(r));
    const recovered: string[] = [];
    const rebounded: string[] = [];
    const notes = new Map<number, string[]>();
    const addNote = (ticketId: number, line: string): void => {
      notes.set(ticketId, [...(notes.get(ticketId) ?? []), line]);
    };

    for (const row of rows) {
      const item = present.get(row.itemId);
      if (!item) {
        // Absorber no es recuperar: la alarma sigue en PRTG, dentro de su device o probe.
        if (row.recoveredAt === null && !absorbed.has(row.itemId)) {
          recovered.push(row.id);
          addNote(row.odooTicketId, this.recoveryNote(row, now));
        }
        continue;
      }
      if (row.recoveredAt !== null) {
        rebounded.push(row.id);
        this.alarmStart.set(row.itemId, now);
        addNote(row.odooTicketId, `Volvió a alarma ${hhmm(now)} — ${item.title}`);
      }
      if (row.label?.signalKey === 'prtg.sensor_warning' && item.signalKey === 'prtg.sensor_down') {
        await this.tickets.updateLabel(row.id, labelFor(item as PrtgItem));
        addNote(row.odooTicketId, `Pasó a Down — ${item.title}`);
      }
    }

    // Primero la DB y después las notas: si la DB falla, la próxima corrida reintenta sin notas duplicadas.
    await this.tickets.setRecovered(recovered, now);
    await this.tickets.setRecovered(rebounded, null);
    await this.postNotes(notes);

    for (const id of [...this.alarmStart.keys()]) if (!present.has(id)) this.alarmStart.delete(id);
    this.booted = true;
  }

  /** Suelta las filas PRTG cuyo ticket ya se cerró en Odoo. Lectura de Odoo fallida → no suelta nada. */
  async releaseClosed(now: Date): Promise<void> {
    const rows = await this.tickets.findOpenByPrefix('PRTG:');
    const ids = [...new Set(rows.map((r) => r.odooTicketId))];
    if (ids.length === 0) return;
    let closed: number[];
    try {
      closed = await this.odoo.getClosedTicketIds(ids);
    } catch (err) {
      this.logError('No se pudo consultar el estado de los tickets PRTG en Odoo', err);
      return;
    }
    await this.tickets.resolveByOdooTicket(closed, now);
  }

  private recoveryNote(row: MonitoringTicket, now: Date): string {
    const start = this.alarmStart.get(row.itemId) ?? row.createdAt;
    const minutes = Math.max(0, Math.round((now.getTime() - start.getTime()) / 60_000));
    const name = row.label ? labelTitle(row.label) : row.itemId;
    return `Recuperado ${hhmm(now)} · estuvo en alarma ${minutes} min — ${name}`;
  }

  private async postNotes(notes: Map<number, string[]>): Promise<void> {
    for (const [odooTicketId, lines] of notes) {
      try {
        await this.odoo.postSystemNote(odooTicketId, lines.join('\n'));
      } catch (err) {
        this.logError(`No se pudo agregar la nota al ticket ${odooTicketId}`, err);
      }
    }
  }

  private logError(message: string, err: unknown): void {
    this.logger.error(`${message}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
