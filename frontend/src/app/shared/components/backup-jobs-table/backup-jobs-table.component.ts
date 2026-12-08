import { Component, Input } from '@angular/core';
import type { BackupJobStatus, BackupItemStatus, BackupProvider } from '../../../core/models/backup.models';

/**
 * Lista de jobs de backup con el diseño del mantenimiento VEEAM_BACKUP:
 * filas con franja de estado, encabezado de columnas y (opcional) pills de resumen.
 */
@Component({
  selector: 'app-backup-jobs-table',
  templateUrl: './backup-jobs-table.component.html',
  styleUrl: './backup-jobs-table.component.scss',
})
export class BackupJobsTableComponent {
  @Input() jobs: BackupJobStatus[] = [];
  @Input() highlightJobIds: string[] = [];
  /** Pills OK / Advertencia / Fallido arriba de la lista (como las VMs del mantenimiento Veeam). */
  @Input() showSummary = false;

  expandedJobId: string | null = null;

  isHighlighted(job: BackupJobStatus): boolean {
    return this.highlightJobIds.includes(job.jobId);
  }

  resultClass(result: string | null): string {
    if (result === 'Success') return 'chip--ok';
    if (result === 'Warning') return 'chip--warn';
    if (result === 'Failed')  return 'chip--crit';
    return 'chip--neutral';
  }

  stateClass(job: BackupJobStatus): string {
    if (job.isRunning)                return 'st-run';
    if (job.lastResult === 'Failed')  return 'st-no';
    if (job.lastResult === 'Warning') return 'st-warn';
    if (job.lastResult === null)      return 'st-neutral';
    return 'st-ok';
  }

  get summaryOk(): number   { return this.jobs.filter(j => j.lastResult === 'Success').length; }
  get summaryWarn(): number { return this.jobs.filter(j => j.lastResult === 'Warning').length; }
  get summaryCrit(): number { return this.jobs.filter(j => j.lastResult === 'Failed').length; }

  hasDetails(job: BackupJobStatus): boolean {
    return (job.items?.length ?? 0) > 0 || !!job.aggregate;
  }

  canExpand(job: BackupJobStatus): boolean {
    return (!!job.lastMessage && (job.lastResult === 'Warning' || job.lastResult === 'Failed')) || this.hasDetails(job);
  }

  // Un fallo duro se muestra con su código (error, cancelled…): la antigüedad en ese caso es un valor centinela.
  itemMeta(item: BackupItemStatus): string {
    if (item.lastCode !== 'ok' && item.lastCode !== 'warning') return item.lastCode;
    return `${item.hoursSinceOk.toFixed(1)}h`;
  }

  isExpanded(job: BackupJobStatus): boolean {
    return this.expandedJobId === job.jobId;
  }

  toggleJob(job: BackupJobStatus): void {
    if (!this.canExpand(job)) return;
    this.expandedJobId = this.isExpanded(job) ? null : job.jobId;
  }

  hoursClass(job: BackupJobStatus): string {
    return job.isStale ? 'hours--stale' : '';
  }

  hoursLabel(job: BackupJobStatus): string {
    if (job.hoursAgo === null) return '—';
    return `${job.hoursAgo.toFixed(1)}h`;
  }

  providerLabel(job: BackupJobStatus): string {
    const labels: Record<BackupProvider, string> = { VEEAM: 'Veeam', ACRONIS: 'Acronis', JETBACKUP: 'JetBackup' };
    return labels[job.provider];
  }
}
