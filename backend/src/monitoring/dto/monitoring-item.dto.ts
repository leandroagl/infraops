import type { BackupJobStatusDto, BackupSourceDto } from '../../backups/dto/backup-status.dto';
import type { ExpirationType } from '../../notifications/dto/expiration-item.dto';

export type MonitoringSource = 'BACKUP' | 'NETWORK' | 'EXPIRATION';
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
}

export interface ExpirationItemDetail {
  kind: 'EXPIRATION';
  type: ExpirationType;
  itemName: string;
  expireDate: string;
  daysUntil: number;
  thresholdDays: number;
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
  detail: BackupItemDetail | NetworkItemDetail | ExpirationItemDetail;
}

export interface MonitoringSourceResultDto {
  source: MonitoringSource;
  ok: boolean;
  error: string | null;
  readAt: string;
  items: MonitoringItemDto[];
}

/** Primera etapa de Backups: lo último guardado + los clientes que el front lee en vivo de a uno. */
export interface BackupSnapshotResultDto extends MonitoringSourceResultDto {
  pendingClientIds: string[];
}
