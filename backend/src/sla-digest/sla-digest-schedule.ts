import { toLocal } from './sla-digest.format';

export interface SlaDigestConfig {
  enabled: boolean;
  /** HH:MM hora local AR, minutos 00 o 30. */
  sendTime: string;
  /** ISO: 1=lunes … 7=domingo. */
  weekdays: number[];
  teamIds: number[];
  /** Día local AR del último envío programado (YYYY-MM-DD). */
  lastSentOn: string | null;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** Fecha local AR como YYYY-MM-DD. */
export function localDateKey(now: Date): string {
  const l = toLocal(now);
  return `${l.getUTCFullYear()}-${pad(l.getUTCMonth() + 1)}-${pad(l.getUTCDate())}`;
}

/**
 * ¿Toca mandar el resumen? Día habilitado, ya pasó la hora y todavía no se mandó hoy:
 * si el backend arranca después de la hora, sale igual ese día.
 */
export function shouldSendNow(cfg: SlaDigestConfig, now: Date): boolean {
  if (!cfg.enabled || cfg.teamIds.length === 0) return false;
  const l = toLocal(now);
  const isoWeekday = l.getUTCDay() === 0 ? 7 : l.getUTCDay();
  if (!cfg.weekdays.includes(isoWeekday)) return false;
  if (`${pad(l.getUTCHours())}:${pad(l.getUTCMinutes())}` < cfg.sendTime) return false;
  return cfg.lastSentOn !== localDateKey(now);
}

/** "Enviar ahora" solo existe en desarrollo: sin NODE_ENV queda bloqueado. */
export function isSendNowAvailable(): boolean {
  return process.env.NODE_ENV === 'development';
}
