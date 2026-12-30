import type { BackupJobStatus, BackupSource } from './backup.models';
import type { ExpirationType } from './notification.models';

export type MonitoringSource = 'BACKUP' | 'NETWORK' | 'EXPIRATION' | 'PRTG';
/** Segmento de URL de `GET /monitoring/sources/:source`. */
export type MonitoringSourcePath = 'backup' | 'network' | 'expiration' | 'prtg';
export type MonitoringSeverity = 'CRIT' | 'WARN' | 'UPCOMING' | 'OK';

export interface BackupItemDetail {
  kind: 'BACKUP';
  jobs: BackupJobStatus[];
  affectedJobIds: string[];
  lastReadAt: string;
  /** Servidores/orígenes leídos: los jobs se agrupan por fuente. */
  sources?: BackupSource[];
}

export interface NetworkItemDetail {
  kind: 'NETWORK';
  siteId: string;
  siteName: string;
  deviceName: string;
  deviceModel: string;
  alertType: string;
  message: string;
  /** La alerta sigue; una WAN ya recuperada se ve 24 h pero no abre ticket automático. */
  ongoing: boolean;
  /** Ticket ya cerrado en Odoo con la alerta todavía activa. */
  closedTicketId: number | null;
}

/** Cuándo corren los tickets automáticos de una fuente (solo lectura, Admin → Monitoreo). */
export interface AutoTicketSchedule {
  source: 'BACKUP' | 'NETWORK' | 'EXPIRATION';
  label: string;
  lastSyncedAt: string | null;
}

/** Respuesta de "Abrir ticket": en Red puede abarcar varias alertas del cliente o sumarse a un ticket abierto. */
export interface CreateTicketResult {
  odooTicketId: number;
  itemIds: string[];
  joined: boolean;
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

export type PrtgItemState = 'ACTIVE' | 'RECOVERED' | 'TICKET_CLOSED';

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
  state: PrtgItemState;
  recoveredAt: string | null;
}

export interface PrtgMuteRequest {
  sensorObjid: number;
  sensorName: string;
  deviceName: string;
  reason?: string;
}

export interface MonitoringItem {
  /** Stable id: BACKUP:{clientId}:{signalKey} | BACKUP:{clientId}:ok */
  id: string;
  source: MonitoringSource;
  signalKey: string;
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

export interface MonitoringSourceResult {
  source: MonitoringSource;
  ok: boolean;
  error: string | null;
  /** PRTG: última lectura OK (null si todavía no hubo ninguna). */
  readAt: string | null;
  items: MonitoringItem[];
  /** PRTG: idle = sin configurar · pending = sin lectura desde el arranque · ok · down = racha de fallas. */
  status?: 'idle' | 'pending' | 'ok' | 'down';
  /** PRTG: primera lectura fallida de la racha actual (solo con status down). */
  failingSince?: string | null;
}

/** Backups, etapa 1: lo último guardado + los clientes a leer en vivo de a uno. */
export interface BackupSnapshotResult extends MonitoringSourceResult {
  pendingClientIds: string[];
}

export interface MonitoringSettings {
  source: MonitoringSource;
  helpdeskTeamId: number | null;
  tagIds: number[];
}

export interface MonitoringSettingsPatch {
  helpdeskTeamId?: number | null;
  tagIds?: number[];
}
