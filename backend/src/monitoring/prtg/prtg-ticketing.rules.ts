import type { MonitoringItemDto, PrtgItemDetail, PrtgTicketLabel } from '../dto/monitoring-item.dto';
import type { MonitoringTicket } from '../entities/monitoring-ticket.entity';
import type { MonitoringItemFirstSeen } from '../entities/monitoring-item-first-seen.entity';
import type { EffectiveMonitoringRules } from '../monitoring-signal-rules.service';
import type { PrtgProbeClientInfo } from '../../prtg/prtg-probes.service';

/** Ventana fija de agrupación por cliente y de cobertura por un padre recién recuperado. */
/** Ventana de "Múltiples alertas": N alertas de un cliente en 3 min (contados desde que pasan su filtro de picos). */
export const PRTG_GROUP_WINDOW_MS = 3 * 60_000;
/** Un hijo cuyo padre se recuperó hace menos de esto reusa el ticket del padre. */
export const PRTG_PARENT_REUSE_MS = 10 * 60_000;
export const PRTG_DEFAULT_DEBOUNCE_MIN = 3;
export const PRTG_DEFAULT_GROUP_THRESHOLD = 5;
export const PRTG_GROUP_SIGNAL = 'prtg.multiple_alerts';

/** Ítem PRTG con cliente: el único que puede tener ticket. */
export type PrtgItem = MonitoringItemDto & { clientId: string; detail: PrtgItemDetail };

/** Clave de first-seen por señal: Warning → Down es una entrada nueva para la señal Down. */
export function firstSeenKey(item: MonitoringItemDto): string {
  return `${item.id}#${item.signalKey}`;
}

export function groupItemId(clientId: string, at: Date): string {
  return `PRTG:${clientId}:group:${at.getTime()}`;
}

export function isGroupRow(row: MonitoringTicket, clientId: string): boolean {
  return row.itemId.startsWith(`PRTG:${clientId}:group:`);
}

/** Fila sintética de un ticket agrupado (de cualquier cliente): nunca se recupera ni se muestra como ítem. */
export function isGroupTicket(row: MonitoringTicket): boolean {
  return row.label?.level === 'group' || row.itemId.includes(':group:');
}

/** Título del ítem armado desde la etiqueta del ticket (mismo formato que el builder). */
export function labelTitle(label: PrtgTicketLabel): string {
  if (label.level === 'probe') return `Probe ${label.probeName} sin conexión`;
  if (label.level === 'device') return `Device ${label.deviceName ?? ''} caído`;
  return `${label.sensorName ?? ''} · ${label.deviceName ?? ''}`;
}

export function joinNote(item: MonitoringItemDto): string {
  return `Se suma: ${item.title} — ${(item.detail as PrtgItemDetail).message}`;
}

export interface EligibilityContext {
  rules: EffectiveMonitoringRules;
  firstSeen: Map<string, MonitoringItemFirstSeen>;
  probes: Map<number, PrtgProbeClientInfo>;
  openItemIds: ReadonlySet<string>;
  now: Date;
}

/** Elegible para ticket automático (el equipo resuelto se chequea antes, a nivel corrida). */
export function isEligible(item: MonitoringItemDto, ctx: EligibilityContext): item is PrtgItem {
  if (item.clientId === null || item.detail.kind !== 'PRTG') return false;
  const detail = item.detail;
  if (detail.acknowledged || detail.muted || ctx.openItemIds.has(item.id)) return false;

  const signal = ctx.rules.resolve(item.signalKey, item.clientId);
  const rule = ctx.rules.rule(item.signalKey);
  if (!signal.enabled || !rule.autoTicket) return false;

  // El probe sin conexión respeta solo el toggle de su señal, no el del probe.
  const isProbeLevel = detail.level === 'probe';
  const probe = ctx.probes.get(detail.probeObjid);
  if (!isProbeLevel && !probe?.autoTicket) return false;

  const fs = ctx.firstSeen.get(firstSeenKey(item));
  if (!fs || fs.autoTicketedAt !== null) return false;
  const debounceMin = signal.threshold ?? PRTG_DEFAULT_DEBOUNCE_MIN;
  if (ctx.now.getTime() - fs.firstSeenAt.getTime() < debounceMin * 60_000) return false;

  // Backlog: lo que ya estaba en alarma al activar la señal (o el probe) no se ticketea.
  const sinces = [rule.autoTicketSince, isProbeLevel ? null : (probe?.autoTicketSince ?? null)]
    .filter((d): d is Date => d !== null);
  if (sinces.length === 0) return true;
  const since = Math.max(...sinces.map((d) => d.getTime()));
  return fs.windowStartAt !== null && fs.windowStartAt.getTime() >= since;
}

export interface Cover {
  row: MonitoringTicket;
  note: string;
}

/**
 * Fila abierta que ya cubre al ítem: (a) un padre reusa el ticket de un hijo absorbido;
 * (b) un hijo listado en un padre abierto, o con su padre recuperado hace menos de 10 min, reusa el del padre.
 */
export function findCover(item: PrtgItem, openRows: MonitoringTicket[], now: Date): Cover | null {
  const d = item.detail;
  if (d.level === 'device' || d.level === 'probe') {
    const absorbed = new Set(d.absorbedItemIds);
    const child = openRows.find((r) => absorbed.has(r.itemId));
    if (child) {
      const note = d.level === 'device' ? `Device ${d.deviceName ?? ''} caído` : `Probe ${d.probeName} sin conexión`;
      return { row: child, note };
    }
  }

  const parent = openRows.find((r) => {
    const label = r.label;
    if (!label || r.clientId !== item.clientId || (label.level !== 'device' && label.level !== 'probe')) return false;
    if (label.absorbedItemIds.includes(item.id)) return true;
    const sameParent = label.level === 'device'
      ? d.deviceObjid !== null && label.deviceObjid === d.deviceObjid
      : label.probeObjid === d.probeObjid;
    return sameParent && r.recoveredAt !== null && now.getTime() - r.recoveredAt.getTime() <= PRTG_PARENT_REUSE_MS;
  });
  return parent ? { row: parent, note: joinNote(item) } : null;
}

export function labelFor(item: PrtgItem): PrtgTicketLabel {
  const d = item.detail;
  return {
    clientName: item.clientName,
    probeName: d.probeName,
    deviceName: d.deviceName,
    sensorName: d.sensorName,
    message: d.message,
    signalKey: item.signalKey,
    level: d.level,
    absorbedItemIds: d.absorbedItemIds,
    probeObjid: d.probeObjid,
    deviceObjid: d.deviceObjid,
  };
}

export function groupLabel(items: PrtgItem[]): PrtgTicketLabel {
  const first = items[0];
  const probeNames = [...new Set(items.map((i) => i.detail.probeName))];
  return {
    clientName: first.clientName,
    probeName: probeNames.join(', '),
    deviceName: null,
    sensorName: null,
    message: `${items.length} alertas`,
    signalKey: PRTG_GROUP_SIGNAL,
    level: 'group',
    absorbedItemIds: items.map((i) => i.id),
    probeObjid: first.detail.probeObjid,
    deviceObjid: null,
  };
}

/** {detalle} del ticket individual: probe, device, sensor, mensaje, último valor y link a PRTG. */
export function itemDetalle(item: PrtgItem): string {
  const d = item.detail;
  return [
    `Probe: ${d.probeName}`,
    d.deviceName ? `Device: ${d.deviceName}` : null,
    d.sensorName ? `Sensor: ${d.sensorName}` : null,
    `Mensaje: ${d.message}`,
    d.lastValue ? `Último valor: ${d.lastValue}` : null,
    d.prtgUrl ? `PRTG: ${d.prtgUrl}` : null,
  ].filter((l): l is string => l !== null).join('\n');
}
