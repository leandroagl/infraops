import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { escapeCsvCell } from '../audit/audit-csv';
import { TICKET_LOG_SOURCES, TicketLogFiltersDto, TicketLogListQueryDto } from './dto/ticket-log-filters.dto';
import type { TicketLogSource, TicketLogTrigger } from './odoo-ticket-log.entity';

export interface TicketLogItem {
  id: string;
  createdAt: string;
  odooTicketId: number;
  source: TicketLogSource;
  trigger: TicketLogTrigger | null;
  userId: string | null;
  userName: string | null;
  clientId: string | null;
  clientName: string | null;
  title: string | null;
  sourceRef: string | null;
}

/** Conteos de la banda resumen. No aplica el filtro de origen: los chips de origen muestran todos. */
export interface TicketLogSummary {
  total: number;
  manual: number;
  auto: number;
  /** Filas del historial migrado, sin dato de apertura. */
  unknown: number;
  bySource: Record<TicketLogSource, number>;
}

export interface TicketLogListResult {
  items: TicketLogItem[];
  /** Total con todos los filtros (para paginar). */
  total: number;
  summary: TicketLogSummary;
}

export interface TicketLogOpener {
  id: string;
  name: string;
}

interface TicketLogRow {
  id: string;
  created_at: Date;
  odoo_ticket_id: number;
  source: TicketLogSource;
  trigger: TicketLogTrigger | null;
  user_id: string | null;
  user_name: string | null;
  client_id: string | null;
  client_name: string | null;
  title: string | null;
  source_ref: string | null;
}

const CSV_MAX_ROWS = 10_000;

const SELECT_ROWS = `
  SELECT tl.id, tl.created_at, tl.odoo_ticket_id, tl.source, tl.trigger, tl.user_id, u.name AS user_name,
         tl.client_id, c.name AS client_name, tl.title, tl.source_ref
  FROM odoo_ticket_log tl
  LEFT JOIN users u ON u.id = tl.user_id
  LEFT JOIN clients c ON c.id = tl.client_id`;

/** WHERE parametrizado (alias tl = odoo_ticket_log). `to` es inclusivo: hasta el final de ese día. */
export function buildTicketLogWhere(
  f: TicketLogFiltersDto,
  opts: { ignoreSource?: boolean } = {},
): { sql: string; params: unknown[] } {
  const conds: string[] = [];
  const params: unknown[] = [];
  const add = (cond: (n: number) => string, value: unknown): void => {
    params.push(value);
    conds.push(cond(params.length));
  };

  if (f.source && !opts.ignoreSource) add((n) => `tl.source = $${n}`, f.source);
  if (f.clientId) add((n) => `tl.client_id = $${n}`, f.clientId);
  if (f.trigger) add((n) => `tl.trigger = $${n}`, f.trigger);
  if (f.userId) add((n) => `tl.user_id = $${n}`, f.userId);
  if (f.from) add((n) => `tl.created_at >= $${n}`, f.from);
  if (f.to) add((n) => `tl.created_at < ($${n}::date + 1)`, f.to);

  return { sql: conds.length ? `WHERE ${conds.join(' AND ')}` : '', params };
}

function toItem(r: TicketLogRow): TicketLogItem {
  return {
    id: r.id,
    createdAt: new Date(r.created_at).toISOString(),
    odooTicketId: r.odoo_ticket_id,
    source: r.source,
    trigger: r.trigger,
    userId: r.user_id,
    userName: r.user_name,
    clientId: r.client_id,
    clientName: r.client_name,
    title: r.title,
    sourceRef: r.source_ref,
  };
}

@Injectable()
export class TicketLogQueryService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async list(q: TicketLogListQueryDto): Promise<TicketLogListResult> {
    const summaryWhere = buildTicketLogWhere(q, { ignoreSource: true });
    const counts = (await this.ds.query(
      `SELECT tl.source, tl.trigger, COUNT(*)::int AS count
       FROM odoo_ticket_log tl ${summaryWhere.sql}
       GROUP BY tl.source, tl.trigger`,
      summaryWhere.params,
    )) as { source: TicketLogSource; trigger: TicketLogTrigger | null; count: number }[];

    const { sql: where, params } = buildTicketLogWhere(q);
    const [{ total }] = (await this.ds.query(
      `SELECT COUNT(*)::int AS total FROM odoo_ticket_log tl ${where}`,
      params,
    )) as { total: number }[];

    const n = params.length;
    const rows = (await this.ds.query(
      `${SELECT_ROWS}
       ${where}
       ORDER BY tl.created_at DESC
       LIMIT $${n + 1} OFFSET $${n + 2}`,
      [...params, q.limit, (q.page - 1) * q.limit],
    )) as TicketLogRow[];

    return { items: rows.map(toItem), total, summary: this.summarize(counts) };
  }

  /** Usuarios que abrieron algún ticket (para el filtro "Abierto por"). */
  async openers(): Promise<TicketLogOpener[]> {
    return (await this.ds.query(
      `SELECT DISTINCT u.id, u.name
       FROM odoo_ticket_log tl
       JOIN users u ON u.id = tl.user_id
       ORDER BY u.name`,
    )) as TicketLogOpener[];
  }

  async exportCsv(f: TicketLogFiltersDto): Promise<string> {
    const { sql: where, params } = buildTicketLogWhere(f);
    const rows = (await this.ds.query(
      `${SELECT_ROWS}
       ${where}
       ORDER BY tl.created_at DESC
       LIMIT ${CSV_MAX_ROWS}`,
      params,
    )) as TicketLogRow[];

    const header = 'fecha,ticket,origen,apertura,abierto_por,cliente,titulo';
    const lines = rows.map((r) =>
      [new Date(r.created_at), r.odoo_ticket_id, r.source, r.trigger, r.user_name, r.client_name, r.title]
        .map(escapeCsvCell)
        .join(','),
    );
    return [header, ...lines].join('\n');
  }

  private summarize(
    counts: { source: TicketLogSource; trigger: TicketLogTrigger | null; count: number }[],
  ): TicketLogSummary {
    const bySource = Object.fromEntries(TICKET_LOG_SOURCES.map((s) => [s, 0])) as Record<TicketLogSource, number>;
    const summary: TicketLogSummary = { total: 0, manual: 0, auto: 0, unknown: 0, bySource };
    for (const c of counts) {
      summary.total += c.count;
      bySource[c.source] = (bySource[c.source] ?? 0) + c.count;
      if (c.trigger === 'MANUAL') summary.manual += c.count;
      else if (c.trigger === 'AUTO') summary.auto += c.count;
      else summary.unknown += c.count;
    }
    return summary;
  }
}
