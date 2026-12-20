// Registro de tickets que InfraOps abre en Odoo (GET /ticket-log). Ver backend/src/ticket-log.

export type TicketLogSource = 'TASK' | 'CYCLE' | 'DEVIATION' | 'BACKUP' | 'NETWORK' | 'EXPIRATION' | 'PRTG';
export type TicketLogTrigger = 'MANUAL' | 'AUTO';

export const TICKET_LOG_SOURCES: TicketLogSource[] = ['TASK', 'CYCLE', 'DEVIATION', 'BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG'];

export interface TicketLogFilters {
  source?: TicketLogSource;
  clientId?: string;
  trigger?: TicketLogTrigger;
  userId?: string;
  /** YYYY-MM-DD */
  from?: string;
  /** YYYY-MM-DD, inclusive */
  to?: string;
}

export interface TicketLogItem {
  id: string;
  createdAt: string;
  odooTicketId: number;
  source: TicketLogSource;
  /** null = historial migrado, sin dato de apertura. */
  trigger: TicketLogTrigger | null;
  userId: string | null;
  userName: string | null;
  clientId: string | null;
  clientName: string | null;
  title: string | null;
  sourceRef: string | null;
}

export interface TicketLogSummary {
  total: number;
  manual: number;
  auto: number;
  unknown: number;
  bySource: Record<TicketLogSource, number>;
}

export interface TicketLogListResult {
  items: TicketLogItem[];
  total: number;
  summary: TicketLogSummary;
}

export interface TicketLogOpener {
  id: string;
  name: string;
}
