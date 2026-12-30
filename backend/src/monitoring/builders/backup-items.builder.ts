import type {
  BackupJobStatusDto,
  ClientBackupStatusDto,
} from '../../backups/dto/backup-status.dto';
import type { BackupProvider } from '../../backups/backup-provider';
import type { MonitoringItemDto } from '../dto/monitoring-item.dto';
import { getMonitoringSignal } from '../monitoring-signals.registry';
import type { SignalResolver } from '../monitoring-signal-rules.service';

const PROVIDER_LABEL: Record<BackupProvider, string> = {
  VEEAM: 'Veeam',
  JETBACKUP: 'JetBackup',
  ACRONIS: 'Acronis',
};

const TITLES: Record<string, string> = {
  'backup.failed': 'Backup fallido',
  'backup.warning': 'Backup con warning',
  'backup.no_data': 'Sin lectura de backups',
};

function titleFor(signalKey: string, staleHours: number): string {
  return signalKey === 'backup.stale' ? `Job sin ejecutar > ${staleHours} h` : TITLES[signalKey];
}

/**
 * Each job lands in one signal only: failed > warning > stale, skipping the signals that are off
 * for the client (a failed job with its signal off can still fall into stale).
 */
function classify(job: BackupJobStatusDto, clientId: string, resolve: SignalResolver): string | null {
  if (job.lastResult === 'Failed' && resolve('backup.failed', clientId).enabled) return 'backup.failed';
  if (job.lastResult === 'Warning' && resolve('backup.warning', clientId).enabled) return 'backup.warning';
  const stale = resolve('backup.stale', clientId);
  // Sin ninguna ejecución registrada también es warning: hay que revisar o depurar el job.
  if (stale.enabled && !job.isRunning && (job.hoursAgo === null || job.hoursAgo > (stale.threshold ?? 0))) {
    return 'backup.stale';
  }
  return null;
}

function subtitleFor(signalKey: string, jobs: BackupJobStatusDto[], staleHours: number): string {
  const names = jobs.map((j) => j.jobName).join(' · ');
  if (signalKey === 'backup.failed') return `${names} — Error`;
  if (signalKey === 'backup.warning') return `${names} — Warning`;
  return `${names} — sin correr hace más de ${staleHours} h`;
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

export function buildBackupItems(statuses: ClientBackupStatusDto[], resolve: SignalResolver): MonitoringItemDto[] {
  const items: MonitoringItemDto[] = [];

  for (const st of statuses) {
    if (st.monitored === false) continue; // sin fuente habilitada: fuera de alcance de Monitoreo
    const base = { source: 'BACKUP' as const, clientId: st.clientId, clientName: st.clientName };
    const sources = st.sources ?? [];
    const unreadable = st.status === 'disconnected' || st.status === 'no_data';

    if (unreadable && resolve('backup.no_data', st.clientId).enabled) {
      const signal = getMonitoringSignal('backup.no_data');
      items.push({
        ...base,
        id: `BACKUP:${st.clientId}:${signal.key}`,
        signalKey: signal.key,
        provider: providerLabel(st.jobs),
        severity: signal.defaultSeverity,
        title: titleFor(signal.key, 0),
        subtitle: signal.label,
        count: 1,
        since: null,
        odooTicketId: null,
        // Con varios servidores, el que respondió aporta sus jobs: el drawer los muestra junto al aviso del caído.
        detail: { kind: 'BACKUP', jobs: st.jobs, affectedJobIds: [], lastReadAt: st.lastReadAt, sources },
      });
    }

    const groups = new Map<string, BackupJobStatusDto[]>();
    for (const job of st.jobs) {
      const key = classify(job, st.clientId, resolve);
      if (key) groups.set(key, [...(groups.get(key) ?? []), job]);
    }

    if (groups.size === 0) {
      if (unreadable) continue; // sin lectura completa no se afirma "Backups OK"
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
        detail: { kind: 'BACKUP', jobs: st.jobs, affectedJobIds: [], lastReadAt: st.lastReadAt, sources },
      });
      continue;
    }

    for (const [key, jobs] of groups) {
      const signal = getMonitoringSignal(key);
      const staleHours = resolve('backup.stale', st.clientId).threshold ?? 0;
      items.push({
        ...base,
        id: `BACKUP:${st.clientId}:${key}`,
        signalKey: key,
        provider: providerLabel(jobs),
        severity: signal.defaultSeverity,
        title: titleFor(key, staleHours),
        subtitle: subtitleFor(key, jobs, staleHours),
        count: jobs.length,
        since: oldestRunAt(jobs),
        odooTicketId: null,
        detail: {
          kind: 'BACKUP',
          jobs: st.jobs,
          affectedJobIds: jobs.map((j) => j.jobId),
          lastReadAt: st.lastReadAt,
          sources,
        },
      });
    }
  }

  return items;
}
