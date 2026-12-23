export const ART_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** "HH:MM" en hora argentina, para notas en tickets de Odoo. */
export function hhmmArt(at: Date): string {
  return new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ART_TIME_ZONE })
    .format(at);
}
