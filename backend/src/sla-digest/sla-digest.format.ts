/**
 * Funciones puras del resumen diario de vencimientos SLA (ver SlaDigestService).
 * Hora local AR = UTC-3 fijo (sin horario de verano), mismo criterio que el dashboard.
 */

export type SlaKind = 'FIRST_RESPONSE' | 'RESOLUTION';

export interface DigestTicket {
  id: number;
  name: string;
  userId: number;
  deadline: Date;
  slaKind: SlaKind | null;
}

export interface UserDigest {
  userId: number;
  overdue: DigestTicket[];
  dueToday: DigestTicket[];
}

export const DIGEST_MAX_ROWS = 20;
export const DIGEST_SUBJECT = 'Tus vencimientos SLA de hoy';

const AR_OFFSET_MS = 3 * 3_600_000;

const pad = (n: number): string => String(n).padStart(2, '0');

/** Formato naive UTC de Odoo: "YYYY-MM-DD HH:MM:SS". */
function toOdooString(d: Date): string {
  return d.toISOString().replace('T', ' ').substring(0, 19);
}

/** Fecha desplazada a hora local AR: leerla con getUTC*. */
export function toLocal(d: Date): Date {
  return new Date(d.getTime() - AR_OFFSET_MS);
}

/** nowStr = now en formato Odoo; endStr = medianoche local AR del día siguiente, en formato Odoo (UTC). */
export function slaDayWindow(now: Date): { nowStr: string; endStr: string } {
  const local = toLocal(now);
  const nextLocalMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return { nowStr: toOdooString(now), endStr: toOdooString(new Date(nextLocalMidnight + AR_OFFSET_MS)) };
}

export function parseOdooDatetime(s: string): Date {
  return new Date(s.replace(' ', 'T') + 'Z');
}

export function formatLocalDateTime(d: Date): string {
  const l = toLocal(d);
  return `${pad(l.getUTCDate())}/${pad(l.getUTCMonth() + 1)}/${l.getUTCFullYear()} ${formatLocalTime(d)}`;
}

export function formatLocalTime(d: Date): string {
  const l = toLocal(d);
  return `${pad(l.getUTCHours())}:${pad(l.getUTCMinutes())}`;
}

/** Agrupa por usuario respetando el orden recibido; vencido = deadline < now. */
export function groupDigests(tickets: DigestTicket[], now: Date): UserDigest[] {
  const byUser = new Map<number, UserDigest>();
  for (const t of tickets) {
    let digest = byUser.get(t.userId);
    if (!digest) {
      digest = { userId: t.userId, overdue: [], dueToday: [] };
      byUser.set(t.userId, digest);
    }
    (t.deadline.getTime() < now.getTime() ? digest.overdue : digest.dueToday).push(t);
  }
  return [...byUser.values()];
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SLA_KIND_LABEL: Record<SlaKind, string> = {
  FIRST_RESPONSE: ' · 1ª respuesta',
  RESOLUTION: ' · resolución',
};

function buildBlock(title: string, tickets: DigestTicket[], odooUrl: string, when: (t: DigestTicket) => string): string {
  if (tickets.length === 0) return '';
  const rows = tickets.slice(0, DIGEST_MAX_ROWS).map(t => {
    const href = `${odooUrl}/mail/view?model=helpdesk.ticket&res_id=${t.id}`;
    const kind = t.slaKind ? SLA_KIND_LABEL[t.slaKind] : '';
    return `<li><a href="${href}">${escapeHtml(t.name)}</a>${kind} - ${when(t)}</li>`;
  });
  const rest = tickets.length - DIGEST_MAX_ROWS;
  const more = rest > 0 ? `<p>Y ${rest} más.</p>` : '';
  return `<p><b>${title} (${tickets.length})</b></p><ul>${rows.join('')}</ul>${more}`;
}

export function buildDigestHtml(digest: UserDigest, odooUrl: string): string {
  return (
    buildBlock('Vencidos', digest.overdue, odooUrl, t => `venció el ${formatLocalDateTime(t.deadline)}`)
    + buildBlock('Vencen hoy', digest.dueToday, odooUrl, t => `vence a las ${formatLocalTime(t.deadline)}`)
  );
}
