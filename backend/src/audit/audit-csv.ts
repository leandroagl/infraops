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
export function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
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
