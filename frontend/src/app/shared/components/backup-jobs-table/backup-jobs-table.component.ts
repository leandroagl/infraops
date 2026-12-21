import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import type { BackupJobStatus, BackupItemStatus, BackupProvider, BackupSource } from '../../../core/models/backup.models';
import { VeeamTroubleshoot, veeamTroubleshoot } from '../../utils/veeam-troubleshoot';

const PROVIDER_LABEL: Record<BackupProvider, string> = { VEEAM: 'Veeam', ACRONIS: 'Acronis', JETBACKUP: 'JetBackup' };
const RESULT_LABEL: Record<string, string> = { Success: 'OK', Warning: 'Warning', Failed: 'Error' };

/** Jobs de un servidor/origen, con lo que necesita el header del grupo. */
export interface BackupJobGroup {
  key: string;
  title: string;
  subtitle: string | null;
  state: 'ok' | 'warn' | 'crit';
  badge: string | null;
  troubleshoot: VeeamTroubleshoot | null;
  error: string | null;
  jobs: BackupJobStatus[];
}

/**
 * Lista de jobs de backup con el diseño del mantenimiento VEEAM_BACKUP:
 * filas con franja de estado, encabezado de columnas y (opcional) pills de resumen.
 */
@Component({
    selector: 'app-backup-jobs-table',
    templateUrl: './backup-jobs-table.component.html',
    styleUrl: './backup-jobs-table.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class BackupJobsTableComponent {
  @Input() jobs: BackupJobStatus[] = [];
  /** Servidores/orígenes leídos: un grupo por cada uno. Sin fuentes (snapshot viejo) se agrupa por proveedor. */
  @Input() sources: BackupSource[] = [];
  @Input() highlightJobIds: string[] = [];
  /** Pills OK / Warning / Error (+ servidores sin respuesta) arriba de la lista. */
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

  get groups(): BackupJobGroup[] {
    if (!this.sources.length) {
      const providers = [...new Set(this.jobs.map(j => j.provider))];
      return providers.map(p => this.group(p, PROVIDER_LABEL[p], null, this.jobs.filter(j => j.provider === p)));
    }
    const known = new Set(this.sources.map(s => s.key));
    const groups = this.sources.map(s => {
      const jobs = this.jobs.filter(j => j.sourceKey === s.key);
      const g = this.group(s.key, PROVIDER_LABEL[s.provider], this.sourceSubtitle(s), jobs);
      if (s.reachable) return g;
      return {
        ...g,
        state: 'crit' as const,
        badge: s.provider === 'VEEAM' ? 'no responde' : null,
        troubleshoot: s.provider === 'VEEAM' && s.host && s.port ? veeamTroubleshoot(s.errorKind ?? 'other', s.host, s.port) : null,
        error: s.error,
      };
    });
    const orphans = this.jobs.filter(j => !j.sourceKey || !known.has(j.sourceKey));
    return orphans.length ? [...groups, this.group('otros', 'Otros', null, orphans)] : groups;
  }

  get unreachableCount(): number {
    return this.sources.filter(s => !s.reachable).length;
  }

  private group(key: string, title: string, subtitle: string | null, jobs: BackupJobStatus[]): BackupJobGroup {
    const isVeeam = key.startsWith('VEEAM');
    return { key, title, subtitle, state: 'ok', badge: isVeeam && subtitle ? 'conectado' : null, troubleshoot: null, error: null, jobs };
  }

  private sourceSubtitle(s: BackupSource): string | null {
    if (s.provider === 'VEEAM') return s.host ? `${s.host}:${s.port}` : null;
    return s.provider === 'JETBACKUP' ? 'WHM de ONDRA' : null;
  }

  resultLabel(result: string | null): string {
    return result ? RESULT_LABEL[result] ?? result : '—';
  }

  trackGroup = (_: number, g: BackupJobGroup): string => g.key;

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
    return `${job.hoursAgo.toFixed(1)} h`;
  }
}
