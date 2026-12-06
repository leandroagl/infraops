import { DocCheckEntry } from './log-item.interface';

/**
 * Cantidad de faltantes de documentación de un log de mantenimiento de servidores.
 * null = el log no tiene control de documentación (otro tipo o anterior a la feature).
 */
export function docGapCountOf(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as { type?: string; docCheck?: DocCheckEntry[] };
  if (p.type !== 'SERVER_HOST_MAINTENANCE' || !Array.isArray(p.docCheck)) return null;
  return p.docCheck.reduce((sum, e) => sum + (e.missing?.length ?? 0), 0);
}
