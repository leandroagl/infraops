import type { MonitoringItemDto, NetworkItemDetail } from '../dto/monitoring-item.dto';

/** Una alerta se suma al ticket de Red abierto del cliente solo si se abrió hace menos de esto. */
export const NETWORK_JOIN_WINDOW_MS = 2 * 60 * 60_000;

export type NetworkPlan =
  | { kind: 'join'; odooTicketId: number; items: MonitoringItemDto[] }
  | { kind: 'group'; items: MonitoringItemDto[] }
  | { kind: 'single'; item: MonitoringItemDto };

export interface ClientTicketsInput {
  /** Alertas que pueden abrir ticket. */
  toOpen: MonitoringItemDto[];
  /** Alertas que solo se suman a un ticket en ventana (WAN ya recuperada en el automático). */
  toJoinOnly: MonitoringItemDto[];
  openTickets: Array<{ odooTicketId: number; openedAt: Date }>;
  groupingEnabled: boolean;
  now: Date;
}

/** Qué hacer con las alertas sin ticket de UN cliente: sumar al ticket en ventana, agrupar o abrir individual. */
export function planClientTickets(input: ClientTicketsInput): NetworkPlan[] {
  const { toOpen, toJoinOnly, openTickets, groupingEnabled, now } = input;
  if (!groupingEnabled) return toOpen.map((item) => ({ kind: 'single', item }));

  const target = openTickets
    .filter((t) => now.getTime() - t.openedAt.getTime() < NETWORK_JOIN_WINDOW_MS)
    .sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime())[0];
  const all = [...toOpen, ...toJoinOnly];
  if (target && all.length > 0) return [{ kind: 'join', odooTicketId: target.odooTicketId, items: all }];

  if (toOpen.length >= 2) return [{ kind: 'group', items: toOpen }];
  if (toOpen.length === 1) return [{ kind: 'single', item: toOpen[0] }];
  return [];
}

const detailOf = (item: MonitoringItemDto): NetworkItemDetail => item.detail as NetworkItemDetail;

/** {detalle} del ticket agrupado: una línea por alerta. */
export function groupTicketDetail(items: MonitoringItemDto[]): string {
  return items.map((i) => {
    const d = detailOf(i);
    return `${d.siteName} · ${d.deviceName} — ${d.message}`;
  }).join('\n');
}

export function joinNote(item: MonitoringItemDto): string {
  const d = detailOf(item);
  return `Se suma: ${item.title} — ${d.siteName} · ${d.deviceName}`;
}

/** Etiqueta guardada en el vínculo (unifi_tickets.label) para la nota de recuperado. */
export function networkTicketLabel(item: MonitoringItemDto): string {
  const d = detailOf(item);
  return `${item.title} · ${d.siteName} · ${d.deviceName}`;
}
