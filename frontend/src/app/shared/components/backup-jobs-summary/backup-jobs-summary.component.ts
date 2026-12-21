import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import type { BackupJobResult, BackupJobStatus } from '../../../core/models/backup.models';

const PILLS: { result: BackupJobResult; cls: string }[] = [
  { result: 'Success', cls: 'ok' },
  { result: 'Warning', cls: 'warn' },
  { result: 'Failed', cls: 'crit' },
];

/** Barra de conteo de jobs por resultado (drawers de Backups y Monitoreo). El contenido proyectado va a la derecha. */
@Component({
    selector: 'app-backup-jobs-summary',
    templateUrl: './backup-jobs-summary.component.html',
    styleUrl: './backup-jobs-summary.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class BackupJobsSummaryComponent {
  @Input() jobs: BackupJobStatus[] = [];

  get pills(): { label: string; cls: string }[] {
    return PILLS
      .map(p => ({ n: this.jobs.filter(j => j.lastResult === p.result).length, ...p }))
      .filter(p => p.n > 0)
      .map(p => ({ label: `${p.n} ${p.result}`, cls: p.cls }));
  }
}
