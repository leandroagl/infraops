import { MonitoringItem, MonitoringSeverity, MonitoringSource } from '../../core/models/monitoring.models';

export type MonitoringMode = 'active' | 'upcoming' | 'all';

export interface MonitoringFilters {
  mode: MonitoringMode;
  sources: MonitoringSource[];
  onlyNoTicket: boolean;
  severity: 'CRIT' | 'WARN' | null;
  query: string;
  /** Un solo cliente (link desde Clientes); null = todos. */
  clientId: string | null;
}

export interface ClientGroup {
  key: string;
  clientName: string;
  items: MonitoringItem[];
  worst: MonitoringSeverity;
  sources: MonitoringSource[];
  noTicketCount: number;
}

export interface MonitoringKpis {
  crit: number;
  critClients: number;
  warn: number;
  warnClients: number;
  noTicket: number;
  oldest: MonitoringItem | null;
}

const SEVERITY_RANK: Record<MonitoringSeverity, number> = { CRIT: 0, WARN: 1, UPCOMING: 2, OK: 3 };
const SOURCE_ORDER: MonitoringSource[] = ['BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG'];

const isActive = (i: MonitoringItem): boolean => i.severity === 'CRIT' || i.severity === 'WARN';
/** PRTG ya se recuperó pero su ticket sigue abierto: se ve en Activos, pero no es una alarma. */
export const isRecovered = (i: MonitoringItem): boolean => i.detail.kind === 'PRTG' && i.detail.state === 'RECOVERED';
const sinceMs = (i: MonitoringItem): number => (i.since ? new Date(i.since).getTime() : Infinity);
const clientKey = (i: MonitoringItem): string => i.clientId ?? 'name:' + i.clientName;

function matchesMode(i: MonitoringItem, mode: MonitoringMode): boolean {
  if (mode === 'active') return isActive(i) || isRecovered(i);
  if (mode === 'upcoming') return i.severity === 'UPCOMING';
  return true;
}

function matchesQuery(i: MonitoringItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [i.clientName, i.title, i.subtitle, i.provider].some(f => f.toLowerCase().includes(q));
}

export function compareItems(a: MonitoringItem, b: MonitoringItem): number {
  return SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || sinceMs(a) - sinceMs(b);
}

export function filterItems(items: MonitoringItem[], f: MonitoringFilters): MonitoringItem[] {
  return items.filter(i =>
    f.sources.includes(i.source) &&
    (f.clientId === null || i.clientId === f.clientId) &&
    matchesMode(i, f.mode) &&
    (!f.onlyNoTicket || (isActive(i) && i.odooTicketId === null)) &&
    (f.severity === null || i.severity === f.severity) &&
    matchesQuery(i, f.query),
  );
}

export function groupByClient(items: MonitoringItem[]): ClientGroup[] {
  const map = new Map<string, MonitoringItem[]>();
  for (const i of items) {
    const k = clientKey(i);
    const list = map.get(k);
    if (list) list.push(i); else map.set(k, [i]);
  }
  const groups: ClientGroup[] = [];
  for (const [key, list] of map) {
    const sorted = [...list].sort(compareItems);
    groups.push({
      key,
      clientName: sorted[0].clientName,
      items: sorted,
      worst: sorted[0].severity,
      sources: SOURCE_ORDER.filter(s => sorted.some(i => i.source === s)),
      noTicketCount: sorted.filter(i => isActive(i) && i.odooTicketId === null).length,
    });
  }
  const oldest = (g: ClientGroup): number => Math.min(...g.items.map(sinceMs));
  return groups.sort((a, b) =>
    SEVERITY_RANK[a.worst] - SEVERITY_RANK[b.worst] ||
    b.items.length - a.items.length ||
    oldest(a) - oldest(b),
  );
}

/** PRTG silenciado, reconocido o con el ticket ya cerrado: se ve en la lista pero no suma a los KPIs. */
export function countsForKpis(i: MonitoringItem): boolean {
  if (i.detail.kind !== 'PRTG') return true;
  return !i.detail.muted && !i.detail.acknowledged && i.detail.state !== 'TICKET_CLOSED';
}

export function computeKpis(items: MonitoringItem[], sources: MonitoringSource[]): MonitoringKpis {
  const scoped = items.filter(i => sources.includes(i.source) && countsForKpis(i));
  const crit = scoped.filter(i => i.severity === 'CRIT');
  const warn = scoped.filter(i => i.severity === 'WARN');
  const active = scoped.filter(isActive);
  const oldest = active.filter(i => i.since).sort((a, b) => sinceMs(a) - sinceMs(b))[0] ?? null;
  return {
    crit: crit.length,
    critClients: new Set(crit.map(clientKey)).size,
    warn: warn.length,
    warnClients: new Set(warn.map(clientKey)).size,
    noTicket: active.filter(i => i.odooTicketId === null).length,
    oldest,
  };
}

export function sourceCounts(items: MonitoringItem[], mode: MonitoringMode, query: string): Record<MonitoringSource, number> {
  const counts: Record<MonitoringSource, number> = { BACKUP: 0, NETWORK: 0, EXPIRATION: 0, PRTG: 0 };
  for (const i of items) {
    if (matchesMode(i, mode) && matchesQuery(i, query)) counts[i.source]++;
  }
  return counts;
}

const SOURCE_CLASS: Record<MonitoringSource, string> = {
  BACKUP: 'src--bkp', NETWORK: 'src--net', EXPIRATION: 'src--exp', PRTG: 'src--prtg',
};

export function sourceClass(source: MonitoringSource): string {
  return SOURCE_CLASS[source];
}

/** Antigüedad compacta desde una fecha ISO: "5m", "15h", "2d". "—" si no hay fecha. */
export function formatAge(since: string | null, now: number = Date.now()): string {
  if (!since) return '—';
  const minutes = Math.max(0, Math.round((now - new Date(since).getTime()) / 60_000));
  if (minutes >= 1440) return `${Math.round(minutes / 1440)}d`;
  if (minutes >= 60) return `${Math.round(minutes / 60)}h`;
  return `${minutes}m`;
}
