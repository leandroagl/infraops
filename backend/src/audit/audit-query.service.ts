import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { toCsv } from './audit-csv';
import { AuditFiltersDto, AuditListQueryDto } from './dto/audit-filters.dto';

export interface AuditLogItem {
  id: string;
  createdAt: string;
  action: string;
  result: string;
  email: string | null;
  userId: string | null;
  userName: string | null;
  ip: string;
  detail: Record<string, unknown> | null;
}

export interface AuditSummary {
  total: number;
  loginsOk: number;
  loginsFailed: number;
  activeUsers: number;
}

export interface AuditListResult {
  items: AuditLogItem[];
  total: number;
  summary: AuditSummary;
}

export interface SuspiciousIp {
  ip: string;
  attempts: number;
  last: string;
}

const CSV_MAX_ROWS = 10_000;

/** WHERE parametrizado (alias al = audit_logs). `to` es inclusivo: hasta el final de ese día. */
export function buildAuditWhere(f: AuditFiltersDto): { sql: string; params: unknown[] } {
  const conds: string[] = [];
  const params: unknown[] = [];
  const add = (cond: (n: number) => string, value: unknown): void => {
    params.push(value);
    conds.push(cond(params.length));
  };

  if (f.userId) add((n) => `al.user_id = $${n}`, f.userId);
  if (f.action) add((n) => `al.action = $${n}`, f.action);
  if (f.result) add((n) => `al.result = $${n}`, f.result);
  if (f.from) add((n) => `al.created_at >= $${n}`, f.from);
  if (f.to) add((n) => `al.created_at < ($${n}::date + 1)`, f.to);

  return { sql: conds.length ? `WHERE ${conds.join(' AND ')}` : '', params };
}

@Injectable()
export class AuditQueryService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async list(q: AuditListQueryDto): Promise<AuditListResult> {
    const { sql: where, params } = buildAuditWhere(q);

    // El resumen trae el total: no hace falta un COUNT aparte para paginar.
    const [s] = (await this.ds.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE al.action = 'LOGIN')::int AS logins_ok,
         COUNT(*) FILTER (WHERE al.action IN ('LOGIN_FAILED', 'LOGIN_LOCKED'))::int AS logins_failed,
         COUNT(DISTINCT al.user_id) FILTER (WHERE al.action = 'LOGIN')::int AS active_users
       FROM audit_logs al ${where}`,
      params,
    )) as { total: number; logins_ok: number; logins_failed: number; active_users: number }[];

    const n = params.length;
    const rows = (await this.ds.query(
      `SELECT al.id, al.created_at, al.action, al.result, al.email, al.user_id,
              u.name AS user_name, al.ip, al.detail
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       ${where}
       ORDER BY al.created_at DESC
       LIMIT $${n + 1} OFFSET $${n + 2}`,
      [...params, q.limit, (q.page - 1) * q.limit],
    )) as {
      id: string;
      created_at: Date;
      action: string;
      result: string;
      email: string | null;
      user_id: string | null;
      user_name: string | null;
      ip: string;
      detail: Record<string, unknown> | null;
    }[];

    return {
      total: s.total,
      summary: {
        total: s.total,
        loginsOk: s.logins_ok,
        loginsFailed: s.logins_failed,
        activeUsers: s.active_users,
      },
      items: rows.map((r) => ({
        id: r.id,
        createdAt: new Date(r.created_at).toISOString(),
        action: r.action,
        result: r.result,
        email: r.email,
        userId: r.user_id,
        userName: r.user_name,
        ip: r.ip,
        detail: r.detail,
      })),
    };
  }

  /** IPs con 3 o más logins fallidos en los últimos 10 minutos. */
  async suspiciousIps(): Promise<SuspiciousIp[]> {
    const rows = (await this.ds.query(
      `SELECT ip, COUNT(*)::int AS attempts, MAX(created_at) AS last
       FROM audit_logs
       WHERE action = 'LOGIN_FAILED' AND created_at >= NOW() - INTERVAL '10 minutes'
       GROUP BY ip
       HAVING COUNT(*) >= 3
       ORDER BY attempts DESC
       LIMIT 100`,
    )) as { ip: string; attempts: number; last: Date }[];
    return rows.map((r) => ({ ip: r.ip, attempts: r.attempts, last: new Date(r.last).toISOString() }));
  }

  async exportCsv(f: AuditFiltersDto): Promise<string> {
    const { sql: where, params } = buildAuditWhere(f);
    const rows = (await this.ds.query(
      `SELECT al.created_at, al.action, al.result, al.email, u.name AS user_name, al.ip
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       ${where}
       ORDER BY al.created_at DESC
       LIMIT ${CSV_MAX_ROWS}`,
      params,
    )) as { created_at: Date; action: string; result: string; email: string | null; user_name: string | null; ip: string }[];
    return toCsv(
      rows.map((r) => ({
        createdAt: new Date(r.created_at),
        action: r.action,
        result: r.result,
        email: r.email,
        userName: r.user_name,
        ip: r.ip,
      })),
    );
  }

  /** Borra los registros anteriores a `before` (YYYY-MM-DD). Devuelve cuántos borró. */
  async purge(before: string): Promise<number> {
    const [, count] = (await this.ds.query('DELETE FROM audit_logs WHERE created_at < $1', [before])) as [
      unknown,
      number,
    ];
    return count ?? 0;
  }
}
