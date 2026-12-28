export const ART_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** "HH:MM" en hora argentina, para notas en tickets de Odoo. */
export function hhmmArt(at: Date): string {
  return new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ART_TIME_ZONE })
    .format(at);
}

/** Primer instante del mes de `at` en hora argentina (UTC-3 fijo, sin horario de verano). */
export function monthStartArt(at: Date): Date {
  const local = new Date(at.getTime() - 3 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1, 3));
}
