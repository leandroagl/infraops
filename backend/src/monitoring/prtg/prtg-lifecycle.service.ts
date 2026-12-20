import { Injectable, Logger } from '@nestjs/common';
import { OdooService } from '../../integrations/odoo/odoo.service';
import type { MonitoringItemDto } from '../dto/monitoring-item.dto';
import type { MonitoringTicket } from '../entities/monitoring-ticket.entity';
import { MonitoringTicketsService } from '../monitoring-tickets.service';
import { isGroupTicket, labelFor, labelTitle, PrtgItem } from './prtg-ticketing.rules';

/** Alarmas crudas de la lectura: la recuperación se decide contra PRTG, no contra los ítems armados. */
export interface PrtgRawAlarms {
  /** Sensores en 4/5/13/14. */
  sensorObjids: ReadonlySet<number>;
  /** Devices con algún sensor en alarma. */
  deviceObjids: ReadonlySet<number>;
  disconnectedProbeObjids: ReadonlySet<number>;
}

const SENSOR_ID = /:sensor:(\d+)$/;

/**
 * La alarma de la fila sigue en PRTG aunque no haya ítem (señal desactivada, probe re-mapeada, sensor absorbido
 * o en Unknown por su probe caída). Solo "Recuperado" cuando la alarma cruda ya no está.
 */
function stillAlarming(row: MonitoringTicket, raw: PrtgRawAlarms): boolean {
  const label = row.label;
  if (!label) return true; // sin etiqueta no se puede decidir: no anotar nada
  if (raw.disconnectedProbeObjids.has(label.probeObjid)) return true;
  switch (label.level) {
    case 'sensor': {
      const match = SENSOR_ID.exec(row.itemId);
      return match !== null && raw.sensorObjids.has(Number(match[1]));
    }
    case 'device':
      return label.deviceObjid !== null && raw.deviceObjids.has(label.deviceObjid);
    default:
      return false; // probe: ya se chequeó arriba
  }
}

const TIME_ZONE = 'America/Argentina/Buenos_Aires';
/** Recuperaciones en una sola corrida a partir de las cuales (y si son más de la mitad) se sospecha de la lectura. */
const MASS_RECOVERY_MIN = 3;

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

  /**
   * items: ítems armados en esta lectura (incluidos silenciados, reconocidos y clientes inactivos), para rebote y
   * escalada. raw: alarmas crudas de PRTG, para decidir la recuperación.
   */
  async process(items: MonitoringItemDto[], raw: PrtgRawAlarms, now: Date): Promise<void> {
    const present = new Map(items.map((i) => [i.id, i]));
    for (const id of present.keys()) {
      if (!this.alarmStart.has(id)) this.alarmStart.set(id, this.booted ? now : null);
    }

    const rows = (await this.tickets.findOpenByPrefix('PRTG:')).filter((r) => !isGroupTicket(r));
    const recovered: MonitoringTicket[] = [];
    const rebounded: string[] = [];
    const notes = new Map<number, string[]>();
    const addNote = (ticketId: number, line: string): void => {
      notes.set(ticketId, [...(notes.get(ticketId) ?? []), line]);
    };

    for (const row of rows) {
      const item = present.get(row.itemId);
      if (!item) {
        if (row.recoveredAt === null && !stillAlarming(row, raw)) recovered.push(row);
        continue;
      }
      if (row.recoveredAt !== null) {
        rebounded.push(row.id);
        this.alarmStart.set(row.itemId, now);
        addNote(row.odooTicketId, `Volvió a alarma ${hhmm(now)} — ${item.title}`);
      }
      if (row.label?.signalKey === 'prtg.sensor_warning' && item.signalKey === 'prtg.sensor_down') {
        // La nota solo con la etiqueta guardada: si falla, la próxima corrida reintenta sin nota duplicada.
        try {
          await this.tickets.updateLabel(row.id, labelFor(item as PrtgItem));
          addNote(row.odooTicketId, `Pasó a Down — ${item.title}`);
        } catch (err) {
          this.logError(`No se pudo actualizar la etiqueta de ${row.itemId}`, err);
        }
      }
    }

    // Muchas recuperaciones juntas suelen ser una lectura rara de PRTG, no una recuperación real: se omiten.
    if (recovered.length >= MASS_RECOVERY_MIN && recovered.length > rows.length / 2) {
      this.logger.warn(`Recuperación masiva sospechosa (${recovered.length} de ${rows.length}), se omite`);
      recovered.length = 0;
    }
    for (const row of recovered) addNote(row.odooTicketId, this.recoveryNote(row, now));

    // Primero la DB y después las notas: si la DB falla, la próxima corrida reintenta sin notas duplicadas.
    await this.tickets.setRecovered(recovered.map((r) => r.id), now);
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
