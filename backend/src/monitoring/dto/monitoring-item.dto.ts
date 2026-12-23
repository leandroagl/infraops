import type { BackupJobStatusDto, BackupSourceDto } from '../../backups/dto/backup-status.dto';
import type { ExpirationType } from '../../notifications/dto/expiration-item.dto';

export type MonitoringSource = 'BACKUP' | 'NETWORK' | 'EXPIRATION' | 'PRTG';
export type MonitoringSeverity = 'CRIT' | 'WARN' | 'UPCOMING' | 'OK';

export interface BackupItemDetail {
  kind: 'BACKUP';
  jobs: BackupJobStatusDto[];
  affectedJobIds: string[];
  lastReadAt: string;
  /** Servidores/orígenes leídos: el drawer agrupa los jobs por fuente y avisa la que no respondió. */
  sources: BackupSourceDto[];
}

export interface NetworkItemDetail {
  kind: 'NETWORK';
  siteId: string;
  siteName: string;
  deviceName: string;
  deviceModel: string;
  alertType: string;
  message: string;
  /** La alerta sigue (WAN: la racha llega hasta ahora). Una WAN ya recuperada se ve 24 h pero no abre ticket automático. */
  ongoing: boolean;
  /** Ticket ya cerrado en Odoo con la alerta todavía activa: "Ticket #X cerrado · sigue offline". */
  closedTicketId: number | null;
}

export interface ExpirationItemDetail {
  kind: 'EXPIRATION';
  type: ExpirationType;
  itemName: string;
  expireDate: string;
  daysUntil: number;
  thresholdDays: number;
}

export interface PrtgAbsorbedAlarm {
  sensorName: string;
  deviceName: string;
  severity: 'CRIT' | 'WARN';
  message: string;
}

export interface PrtgItemDetail {
  kind: 'PRTG';
  level: 'sensor' | 'device' | 'probe';
  probeObjid: number;
  probeName: string;
  deviceObjid: number | null;
  deviceName: string | null;
  sensorObjid: number | null;
  sensorName: string | null;
  group: string | null;
  message: string;
  lastValue: string | null;
  prtgUrl: string | null;
  acknowledged: boolean;
  muted: boolean;
  absorbed: PrtgAbsorbedAlarm[];
  absorbedItemIds: string[];
  state: 'ACTIVE' | 'RECOVERED' | 'TICKET_CLOSED';
  recoveredAt: string | null;
}

/** Etiqueta guardada con el ticket PRTG: lo mínimo para mostrarlo sin releer PRTG (no es inventario). */
export interface PrtgTicketLabel {
  clientName: string;
  probeName: string;
  deviceName: string | null;
  sensorName: string | null;
  message: string;
  signalKey: string;
  /** 'group': fila sintética del ticket agrupado "Múltiples alertas" (absorbedItemIds = ítems que cubre). */
  level: 'sensor' | 'device' | 'probe' | 'group';
  absorbedItemIds: string[];
  probeObjid: number;
  deviceObjid: number | null;
}

export interface MonitoringItemDto {
  /** Stable id: BACKUP:{clientId}:{signalKey} | BACKUP:{clientId}:ok */
  id: string;
  source: MonitoringSource;
  signalKey: string;
  /** 'Veeam' | 'JetBackup' | 'Acronis' | 'UniFi' | 'Garantía' | 'Certificado' | 'Dominio' | 'Licencia' | 'Revisión de servicio' */
  provider: string;
  severity: MonitoringSeverity;
  clientId: string | null;
  clientName: string;
  title: string;
  subtitle: string;
  /** Grouped count (backups); 1 for the rest. */
  count: number;
  since: string | null;
  odooTicketId: number | null;
  detail: BackupItemDetail | NetworkItemDetail | ExpirationItemDetail | PrtgItemDetail;
}

export interface MonitoringSourceResultDto {
  source: MonitoringSource;
  ok: boolean;
  error: string | null;
  /** Hora de la lectura. PRTG: última lectura OK (null si todavía no hubo ninguna). */
  readAt: string | null;
  items: MonitoringItemDto[];
  /** PRTG: idle = sin configurar · pending = sin lectura desde el arranque · ok · down = racha de fallas. */
  status?: 'idle' | 'pending' | 'ok' | 'down';
  /** PRTG: primera lectura fallida de la racha actual (banner "PRTG sin conexión desde…"); null si la última salió bien. */
  failingSince?: string | null;
}

/** Primera etapa de Backups: lo último guardado + los clientes que el front lee en vivo de a uno. */
export interface BackupSnapshotResultDto extends MonitoringSourceResultDto {
  pendingClientIds: string[];
}
