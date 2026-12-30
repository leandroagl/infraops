import type { BackupProvider } from '../backup-provider';
import type { BackupAggregate, BackupItemStatus } from '../../integrations/veeam/dto/veeam-api.dto';
import type { VeeamErrorKind } from '../../integrations/veeam/veeam-errors';

export type JobResult = 'Success' | 'Warning' | 'Failed';
export type ClientStatus = 'ok' | 'warn' | 'crit' | 'no_data' | 'disconnected';

export class BackupJobStatusDto {
  provider: BackupProvider;
  jobId: string;
  jobName: string;
  jobType: string;
  isRunning: boolean;
  lastResult: JobResult | null;
  lastMessage: string | null;
  lastRunAt: string | null;
  hoursAgo: number | null;
  isStale: boolean;
  items?: BackupItemStatus[];
  aggregate?: BackupAggregate | null;
  /** Fuente de la que salió el job (BackupSourceDto.key); falta en los snapshots viejos. */
  sourceKey?: string;
}

/**
 * Una fuente leída para el cliente: cada servidor Veeam (VEEAM:<configId>), el WHM de JetBackup o Acronis.
 * Monitoreo agrupa los jobs por fuente y muestra el aviso de la que no respondió.
 */
export class BackupSourceDto {
  key: string;
  provider: BackupProvider;
  host: string | null;
  port: number | null;
  reachable: boolean;
  error: string | null;
  /** Solo Veeam: tipo de falla para el aviso "Revisar configuración". */
  errorKind: VeeamErrorKind | null;
}

export class ClientBackupStatusDto {
  clientId: string;
  clientName: string;
  status: ClientStatus;
  totalJobs: number;
  okCount: number;
  warnCount: number;
  critCount: number;
  hasRunningJob: boolean;
  lastReadAt: string;
  jobs: BackupJobStatusDto[];
  sources?: BackupSourceDto[];
  isSnapshot?: boolean;
  /** false = no enabled backup source (out of monitoring scope); undefined/true otherwise. */
  monitored?: boolean;
}
