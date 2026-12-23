import type { MonitoringSource } from './dto/monitoring-item.dto';

export interface MonitoringSignal {
  key: string;
  source: MonitoringSource;
  label: string;
  defaultSeverity: 'CRIT' | 'WARN';
  valueType: 'number' | 'boolean';
  /** Frase del umbral editable: "{before} [n] {after}". Solo señales numéricas. */
  phrase?: { before: string; after: string };
  defaultThreshold?: number;
}

import { BACKUP_STALE_HOURS } from '../backups/backup-provider';
export { BACKUP_STALE_HOURS };
export const NETWORK_GROUP_SIGNAL = 'network.multiple_alerts';
export const MONITORING_SOURCES: MonitoringSource[] = ['BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG'];
export const EXPIRATION_DEFAULT_THRESHOLD_DAYS = 15;
export const EXPIRATION_HORIZON_DAYS = 45;

export const MONITORING_SIGNALS: MonitoringSignal[] = [
  { key: 'backup.failed', source: 'BACKUP', label: 'Un job de backup falló', defaultSeverity: 'CRIT', valueType: 'boolean' },
  { key: 'backup.warning', source: 'BACKUP', label: 'Un job de backup terminó con warning', defaultSeverity: 'WARN', valueType: 'boolean' },
  { key: 'backup.stale', source: 'BACKUP', label: `Un job no corre hace más de ${BACKUP_STALE_HOURS} h`, defaultSeverity: 'WARN', valueType: 'number', phrase: { before: 'Un job no corre hace más de', after: 'h' }, defaultThreshold: BACKUP_STALE_HOURS },
  { key: 'backup.no_data', source: 'BACKUP', label: 'No se pudo leer el estado de backups del cliente', defaultSeverity: 'WARN', valueType: 'boolean' },
  { key: 'network.wan_down', source: 'NETWORK', label: 'WAN caída', defaultSeverity: 'CRIT', valueType: 'boolean' },
  { key: 'network.console_offline', source: 'NETWORK', label: 'Consola UniFi offline', defaultSeverity: 'CRIT', valueType: 'boolean' },
  { key: 'network.wan_failover', source: 'NETWORK', label: 'WAN en failover', defaultSeverity: 'WARN', valueType: 'boolean' },
  { key: 'network.device_offline', source: 'NETWORK', label: 'Dispositivo de red offline', defaultSeverity: 'WARN', valueType: 'boolean' },
  // No es un tipo de alerta: activa la agrupación por cliente y da los textos del ticket agrupado.
  { key: 'network.multiple_alerts', source: 'NETWORK', label: 'Agrupar en un ticket si un cliente tiene más de 1 alerta', defaultSeverity: 'CRIT', valueType: 'boolean' },
  { key: 'expiration.expired', source: 'EXPIRATION', label: 'Vencimiento ya vencido', defaultSeverity: 'CRIT', valueType: 'boolean' },
  { key: 'expiration.asset_warranty', source: 'EXPIRATION', label: 'Garantía próxima a vencer', defaultSeverity: 'WARN', valueType: 'boolean' },
  { key: 'expiration.certificate', source: 'EXPIRATION', label: 'Certificado próximo a vencer', defaultSeverity: 'WARN', valueType: 'boolean' },
  { key: 'expiration.domain', source: 'EXPIRATION', label: 'Dominio próximo a vencer', defaultSeverity: 'WARN', valueType: 'boolean' },
  { key: 'expiration.software', source: 'EXPIRATION', label: 'Licencia próxima a vencer', defaultSeverity: 'WARN', valueType: 'boolean' },
  { key: 'expiration.service_review', source: 'EXPIRATION', label: 'Revisión de servicio próxima', defaultSeverity: 'WARN', valueType: 'boolean' },
  ...(
    [
      ['prtg.sensor_down', 'Sensor en Down', 'CRIT'],
      ['prtg.sensor_warning', 'Sensor en Warning', 'WARN'],
      ['prtg.device_down', 'Device caído', 'CRIT'],
      ['prtg.probe_disconnected', 'Probe sin conexión', 'CRIT'],
    ] as const
  ).map(([key, label, defaultSeverity]): MonitoringSignal => ({
    key, source: 'PRTG', label, defaultSeverity, valueType: 'number',
    phrase: { before: `${label} por más de`, after: 'min' }, defaultThreshold: 3,
  })),
  {
    key: 'prtg.multiple_alerts', source: 'PRTG', label: 'Múltiples alertas de un cliente', defaultSeverity: 'CRIT',
    valueType: 'number', phrase: { before: 'Agrupar en un ticket si un cliente suma más de', after: 'alertas en 3 min' },
    defaultThreshold: 5,
  },
];

export type CatalogSource = 'BACKUP' | 'NETWORK' | 'PRTG';

/** Señales editables desde el catálogo de Admin (Vencimientos no entra: tiene su propia config). */
export function getCatalogSignals(source: CatalogSource): MonitoringSignal[] {
  return MONITORING_SIGNALS.filter((s) => s.source === source);
}

export function getMonitoringSignal(key: string): MonitoringSignal {
  const signal = MONITORING_SIGNALS.find((s) => s.key === key);
  if (!signal) throw new Error(`Unknown monitoring signal: ${key}`);
  return signal;
}
