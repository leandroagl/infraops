// Export CSV de auditoría.

export interface AuditCsvRow {
  createdAt: Date | string;
  action: string;
  result: string;
  email: string | null;
  userName: string | null;
  ip: string;
}

/**
 * Celda entre comillas. Excel/LibreOffice ejecutan como fórmula lo que empieza con = + - @:
 * se antepone ' para que quede como texto (un email o un nombre podría traer una fórmula).
 */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  return JSON.stringify(value) ?? '';
}

export function escapeCsvCell(value: unknown): string {
  const s = cellText(value);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(rows: AuditCsvRow[]): string {
  const header = 'fecha,accion,resultado,email,usuario,ip';
  const lines = rows.map((r) =>
    [r.createdAt, r.action, r.result, r.email, r.userName, r.ip].map(escapeCsvCell).join(','),
  );
  return [header, ...lines].join('\n');
}
