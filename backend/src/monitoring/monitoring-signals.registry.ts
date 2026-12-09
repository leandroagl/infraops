import type { MonitoringSource } from './dto/monitoring-item.dto';

export interface MonitoringSignal {
  key: string;
  source: MonitoringSource;
  label: string;
  defaultSeverity: 'CRIT' | 'WARN';
}

import { BACKUP_STALE_HOURS } from '../backups/backup-provider';
export { BACKUP_STALE_HOURS };
export const MONITORING_SOURCES: MonitoringSource[] = ['BACKUP', 'NETWORK', 'EXPIRATION'];
export const EXPIRATION_DEFAULT_THRESHOLD_DAYS = 15;
export const EXPIRATION_HORIZON_DAYS = 90;

export const MONITORING_SIGNALS: MonitoringSignal[] = [
  { key: 'backup.failed', source: 'BACKUP', label: 'Un job de backup falló', defaultSeverity: 'CRIT' },
  { key: 'backup.warning', source: 'BACKUP', label: 'Un job de backup terminó con warning', defaultSeverity: 'WARN' },
  { key: 'backup.stale', source: 'BACKUP', label: `Un job no corre hace más de ${BACKUP_STALE_HOURS} h`, defaultSeverity: 'WARN' },
  { key: 'backup.no_data', source: 'BACKUP', label: 'No se pudo leer el estado de backups del cliente', defaultSeverity: 'WARN' },
  { key: 'network.wan_down', source: 'NETWORK', label: 'WAN caída', defaultSeverity: 'CRIT' },
  { key: 'network.console_offline', source: 'NETWORK', label: 'Consola UniFi offline', defaultSeverity: 'CRIT' },
  { key: 'network.wan_failover', source: 'NETWORK', label: 'WAN en failover', defaultSeverity: 'WARN' },
  { key: 'network.device_offline', source: 'NETWORK', label: 'Dispositivo de red offline', defaultSeverity: 'WARN' },
  { key: 'expiration.expired', source: 'EXPIRATION', label: 'Vencimiento ya vencido', defaultSeverity: 'CRIT' },
  { key: 'expiration.asset_warranty', source: 'EXPIRATION', label: 'Garantía próxima a vencer', defaultSeverity: 'WARN' },
  { key: 'expiration.certificate', source: 'EXPIRATION', label: 'Certificado próximo a vencer', defaultSeverity: 'WARN' },
  { key: 'expiration.domain', source: 'EXPIRATION', label: 'Dominio próximo a vencer', defaultSeverity: 'WARN' },
  { key: 'expiration.software', source: 'EXPIRATION', label: 'Licencia próxima a vencer', defaultSeverity: 'WARN' },
];

export function getMonitoringSignal(key: string): MonitoringSignal {
  const signal = MONITORING_SIGNALS.find((s) => s.key === key);
  if (!signal) throw new Error(`Unknown monitoring signal: ${key}`);
  return signal;
}
