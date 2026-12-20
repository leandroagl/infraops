import type { MonitoringItemDto, PrtgItemDetail } from '../dto/monitoring-item.dto';
import type { MonitoringItemFirstSeen } from '../entities/monitoring-item-first-seen.entity';
import type { MonitoringTicket } from '../entities/monitoring-ticket.entity';
import { firstSeenKey, isGroupTicket, labelTitle } from './prtg-ticketing.rules';

export interface PrtgViewInput {
  /** Foto del poll (ítems activos). */
  items: MonitoringItemDto[];
  /** Filas PRTG abiertas de monitoring_tickets. */
  openRows: MonitoringTicket[];
  /** First-seen de los ítems activos, por clave item#señal. */
  firstSeen: Map<string, MonitoringItemFirstSeen>;
  activeClientIds: ReadonlySet<string>;
}

const isVisible = (clientId: string | null, active: ReadonlySet<string>): boolean =>
  clientId !== null && active.has(clientId);

/**
 * Lo que ve /monitoreo de PRTG: ítems activos con su ticket abierto (o "Ticket cerrado · sigue en alarma" si ya se
 * ticketeó y la fila se soltó al cerrarse en Odoo) + ítems recuperados con ticket abierto, armados desde la etiqueta.
 * Solo clientes activos: ni inactivos ni probes sin asignar (clientId null), que serían ruido.
 */
export function buildPrtgView({ items, openRows, firstSeen, activeClientIds }: PrtgViewInput): MonitoringItemDto[] {
  const rows = openRows.filter((r) => !isGroupTicket(r));
  const rowByItem = new Map(rows.map((r) => [r.itemId, r]));
  const present = new Set(items.map((i) => i.id));

  const active = items
    .filter((i) => isVisible(i.clientId, activeClientIds))
    .map((i) => {
      const row = rowByItem.get(i.id);
      if (row) return { ...i, odooTicketId: row.odooTicketId };
      if (firstSeen.get(firstSeenKey(i))?.autoTicketedAt && i.detail.kind === 'PRTG') {
        return { ...i, detail: { ...i.detail, state: 'TICKET_CLOSED' as const } };
      }
      return i;
    });

  const recovered = rows
    .filter((r) => r.recoveredAt !== null && r.label !== null && !present.has(r.itemId))
    .filter((r) => isVisible(r.clientId, activeClientIds))
    .map(recoveredItem);

  return [...active, ...recovered];
}

function recoveredItem(row: MonitoringTicket): MonitoringItemDto {
  const label = row.label!;
  const level = label.level === 'group' ? 'sensor' : label.level;
  const sensorMatch = /:sensor:(\d+)$/.exec(row.itemId);
  const detail: PrtgItemDetail = {
    kind: 'PRTG', level, probeObjid: label.probeObjid, probeName: label.probeName,
    deviceObjid: label.deviceObjid, deviceName: label.deviceName,
    sensorObjid: sensorMatch ? Number(sensorMatch[1]) : null, sensorName: label.sensorName,
    group: null, message: label.message, lastValue: null, prtgUrl: null, acknowledged: false, muted: false,
    absorbed: [], absorbedItemIds: label.absorbedItemIds, state: 'RECOVERED', recoveredAt: row.recoveredAt!.toISOString(),
  };
  return {
    id: row.itemId, source: 'PRTG', signalKey: label.signalKey, provider: 'PRTG', severity: 'OK',
    clientId: row.clientId, clientName: label.clientName, title: labelTitle(label), subtitle: label.message,
    count: 1, since: null, odooTicketId: row.odooTicketId, detail,
  };
}
