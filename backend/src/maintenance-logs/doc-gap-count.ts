import { DocCheckEntry, NasDocCheckEntry, RouterDocCheck, UpsDocCheckEntry, VeeamDocCheck } from './log-item.interface';

/**
 * Cantidad de faltantes de documentación de un log de mantenimiento (servidores, routers, NAS, UPS o Veeam).
 * null = el log no tiene control de documentación (otro tipo o anterior a la feature).
 */
export function docGapCountOf(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as { type?: string; docCheck?: unknown };

  if (p.type === 'SERVER_HOST_MAINTENANCE') {
    if (!Array.isArray(p.docCheck)) return null;
    return (p.docCheck as DocCheckEntry[]).reduce((sum, e) => sum + (e.missing?.length ?? 0), 0);
  }

  if (p.type === 'ROUTER_MAINTENANCE') {
    const doc = p.docCheck as RouterDocCheck | undefined;
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
    // Errores de coherencia (red superpuesta, IP repetida, HA misma IP) cuentan igual que faltantes.
    return (doc.missing?.length ?? 0) + (doc.errors?.length ?? 0);
  }

  if (p.type === 'QNAP_MAINTENANCE') {
    if (!Array.isArray(p.docCheck)) return null;
    return (p.docCheck as NasDocCheckEntry[]).reduce(
      (sum, e) => sum + (e.missing?.length ?? 0) + (e.errors?.length ?? 0),
      0,
    );
  }

  if (p.type === 'UPS_CONTROL') {
    if (!Array.isArray(p.docCheck)) return null;
    // El aviso de reemplazo de batería vencido no cuenta: solo faltantes.
    return (p.docCheck as UpsDocCheckEntry[]).reduce((sum, e) => sum + (e.missing?.length ?? 0), 0);
  }

  if (p.type === 'VEEAM_BACKUP') {
    const doc = p.docCheck as VeeamDocCheck | undefined;
    if (!doc || !Array.isArray(doc.missing)) return null;
    return doc.missing.length;
  }

  return null;
}
