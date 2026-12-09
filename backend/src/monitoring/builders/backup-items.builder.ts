import type {
  BackupJobStatusDto,
  ClientBackupStatusDto,
} from '../../backups/dto/backup-status.dto';
import type { BackupProvider } from '../../backups/backup-provider';
import type { MonitoringItemDto } from '../dto/monitoring-item.dto';
import { BACKUP_STALE_HOURS, getMonitoringSignal } from '../monitoring-signals.registry';

const PROVIDER_LABEL: Record<BackupProvider, string> = {
  VEEAM: 'Veeam',
  JETBACKUP: 'JetBackup',
  ACRONIS: 'Acronis',
};

const TITLES: Record<string, string> = {
  'backup.failed': 'Backup fallido',
  'backup.warning': 'Backup con warning',
  'backup.stale': `Job sin ejecutar > ${BACKUP_STALE_HOURS} h`,
  'backup.no_data': 'Sin lectura de backups',
};

function isStale(job: BackupJobStatusDto): boolean {
  // Sin ninguna ejecución registrada también es warning: hay que revisar o depurar el job.
  return !job.isRunning && (job.hoursAgo === null || job.hoursAgo > BACKUP_STALE_HOURS);
}

/** Each job lands in one signal only: failed > warning > stale. */
function classify(job: BackupJobStatusDto): string | null {
  if (job.lastResult === 'Failed') return 'backup.failed';
  if (job.lastResult === 'Warning') return 'backup.warning';
  if (isStale(job)) return 'backup.stale';
  return null;
}

function subtitleFor(signalKey: string, jobs: BackupJobStatusDto[]): string {
  const names = jobs.map((j) => j.jobName).join(' · ');
  if (signalKey === 'backup.failed') return `${names} — Failed`;
  if (signalKey === 'backup.warning') return `${names} — Warning`;
  return `${names} — sin correr hace más de ${BACKUP_STALE_HOURS} h`;
}

function oldestRunAt(jobs: BackupJobStatusDto[]): string | null {
  const dates = jobs.map((j) => j.lastRunAt).filter((d): d is string => !!d);
  if (dates.length === 0) return null;
  return dates.reduce((min, d) => (new Date(d) < new Date(min) ? d : min));
}

function providerLabel(jobs: BackupJobStatusDto[]): string {
  const labels = [...new Set(jobs.map((j) => PROVIDER_LABEL[j.provider]))];
  return labels.join(' + ');
}

export function buildBackupItems(statuses: ClientBackupStatusDto[]): MonitoringItemDto[] {
  const items: MonitoringItemDto[] = [];

  for (const st of statuses) {
    if (st.monitored === false) continue; // sin fuente habilitada: fuera de alcance de Monitoreo
    const base = { source: 'BACKUP' as const, clientId: st.clientId, clientName: st.clientName };

    if (st.status === 'disconnected' || st.status === 'no_data') {
      const signal = getMonitoringSignal('backup.no_data');
      items.push({
        ...base,
        id: `BACKUP:${st.clientId}:${signal.key}`,
        signalKey: signal.key,
        provider: providerLabel(st.jobs),
        severity: signal.defaultSeverity,
        title: TITLES[signal.key],
        subtitle: signal.label,
        count: 1,
        since: null,
        odooTicketId: null,
        detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: st.lastReadAt },
      });
      continue;
    }

    const groups = new Map<string, BackupJobStatusDto[]>();
    for (const job of st.jobs) {
      const key = classify(job);
      if (key) groups.set(key, [...(groups.get(key) ?? []), job]);
    }

    if (groups.size === 0) {
      items.push({
        ...base,
        id: `BACKUP:${st.clientId}:ok`,
        signalKey: 'backup.ok',
        provider: providerLabel(st.jobs),
        severity: 'OK',
        title: 'Backups OK',
        subtitle: `${st.jobs.length} jobs`,
        count: 1,
        since: null,
        odooTicketId: null,
        detail: { kind: 'BACKUP', jobs: st.jobs, affectedJobIds: [], lastReadAt: st.lastReadAt },
      });
      continue;
    }

    for (const [key, jobs] of groups) {
      const signal = getMonitoringSignal(key);
      items.push({
        ...base,
        id: `BACKUP:${st.clientId}:${key}`,
        signalKey: key,
        provider: providerLabel(jobs),
        severity: signal.defaultSeverity,
        title: TITLES[key],
        subtitle: subtitleFor(key, jobs),
        count: jobs.length,
        since: oldestRunAt(jobs),
        odooTicketId: null,
        detail: {
          kind: 'BACKUP',
          jobs: st.jobs,
          affectedJobIds: jobs.map((j) => j.jobId),
          lastReadAt: st.lastReadAt,
        },
      });
    }
  }

  return items;
}
