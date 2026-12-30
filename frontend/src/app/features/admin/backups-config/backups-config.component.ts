import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { BackupsService } from '../../../core/services/backups.service';
import { BackupsConfigDialogComponent } from './backups-config-dialog/backups-config-dialog.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import type { BackupConfig, VeeamClientConfig } from '../../../core/models/backup.models';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { matchesSearch } from '../../../shared/utils/search';
import { ListPrefs, SortDir, sortByName } from '../../../shared/utils/list-prefs';
import { expandCollapse, listHost, listItem } from '../../../shared/animations/motion';

export const BACKUPS_PREFS_KEY = 'infraops.admin.backups';

type Provider = BackupConfig['provider'];

const PROVIDERS: { provider: Provider; label: string; color: string; note: string }[] = [
  { provider: 'VEEAM',     label: 'Veeam',     color: 'var(--srv)',    note: 'host : puerto del servidor del cliente' },
  { provider: 'JETBACKUP', label: 'JetBackup', color: 'var(--purple)', note: 'job del WHM de ONDRA' },
  { provider: 'ACRONIS',   label: 'Acronis',   color: 'var(--accent)', note: 'plan · tenant' },
];

export interface BackupGroup {
  provider: Provider;
  label: string;
  color: string;
  note: string;
  rows: BackupConfig[];
  total: number;
  enabledCount: number;
}

/** Admin → Backups: configuraciones por cliente agrupadas por proveedor, formato dr-* (ver _rules-layout). */
@Component({
    selector: 'app-backups-config',
    templateUrl: './backups-config.component.html',
    styleUrl: './backups-config.component.scss',
    animations: [expandCollapse, listHost, listItem],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class BackupsConfigComponent implements OnInit {
  configs: BackupConfig[] = [];
  loading = false;
  loadError = false;
  saved = false;
  search = '';
  /** Orden por nombre y cards colapsadas, recordados en localStorage. */
  readonly prefs = new ListPrefs(BACKUPS_PREFS_KEY);
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly svc: BackupsService,
    private readonly dialog: MatDialog,
    private readonly toast: ToastService,
  ) {}

  get groups(): BackupGroup[] {
    const rows = this.configs.filter(c => matchesSearch(this.search, c.clientName, this.detailLabel(c)));
    return PROVIDERS
      .map(p => {
        const groupRows = sortByName(rows.filter(r => r.provider === p.provider), r => r.clientName, this.prefs.sortDir);
        const total = this.configs.filter(c => c.provider === p.provider);
        return { ...p, rows: groupRows, total: total.length, enabledCount: total.filter(c => c.isEnabled).length };
      })
      .filter(g => g.rows.length > 0);
  }

  /** Con búsqueda activa todas las cards se muestran abiertas, para ver los resultados. */
  isOpen(g: BackupGroup): boolean {
    return !!this.search.trim() || !this.prefs.isCollapsed(g.provider);
  }

  toggleGroup(g: BackupGroup): void {
    this.prefs.toggleCollapsed(g.provider);
  }

  onSortChange(dir: SortDir): void {
    this.prefs.setSort(dir);
  }

  get summary() {
    const count = (p: Provider) => this.configs.filter(c => c.provider === p).length;
    return {
      total: this.configs.length,
      veeam: count('VEEAM'),
      jetbackup: count('JETBACKUP'),
      acronis: count('ACRONIS'),
      disabled: this.configs.filter(c => !c.isEnabled).length,
    };
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.loadError = false;
    this.svc.listConfigs().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: configs => { this.configs = configs; this.loading = false; },
      error: () => { this.loading = false; this.loadError = true; },
    });
  }

  trackRow = (_: number, c: BackupConfig): string => `${c.provider}:${c.id}`;
  trackGroup = (_: number, g: BackupGroup): string => g.provider;

  openDialog(config?: BackupConfig): void {
    this.dialog
      .open(BackupsConfigDialogComponent, { data: config ?? null, panelClass: 'dlg-md', maxWidth: '92vw' })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(saved => { if (saved) this.load(); });
  }

  /** Habilita/deshabilita inline con actualización optimista; si falla, vuelve atrás. */
  toggleEnabled(config: BackupConfig, isEnabled: boolean): void {
    this.replace({ ...config, isEnabled } as BackupConfig);
    const call$: Observable<unknown> = config.provider === 'JETBACKUP'
      ? this.svc.updateJetbackupConfig(config.id, { isEnabled })
      : config.provider === 'ACRONIS'
        ? this.svc.updateAcronisConfig(config.id, { isEnabled })
        : this.svc.updateConfig(config.id, { isEnabled });
    call$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.saved = true; },
      error: (err: { error?: { message?: string } }) => {
        this.replace(config);
        this.saved = false;
        this.toast.error(err?.error?.message ?? 'No se pudo guardar el cambio.');
      },
    });
  }

  testConnection(config: VeeamClientConfig): void {
    this.svc.testConnection(config.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next:  result => (result.success ? this.toast.ok(result.message) : this.toast.error(result.message)),
      error: ()     => this.toast.error('Error al conectar'),
    });
  }

  /** Qué se monitorea en cada fila: host (Veeam), job (JetBackup) o plan · tenant (Acronis). */
  detailLabel(config: BackupConfig): string {
    switch (config.provider) {
      case 'JETBACKUP': return config.jobName;
      case 'ACRONIS':   return config.tenantName ? `${config.policyName} · ${config.tenantName}` : config.policyName;
      default:          return config.host;
    }
  }

  delete(config: BackupConfig): void {
    const message = config.provider === 'JETBACKUP'
      ? `¿Eliminar configuración de ${config.clientName} — ${config.jobName}?`
      : config.provider === 'ACRONIS'
        ? `¿Eliminar configuración de ${config.clientName} — ${config.policyName}?`
        : `¿Eliminar configuración de ${config.clientName || config.host}?`;

    this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Eliminar configuración', message },
      panelClass: 'dlg-sm', maxWidth: '92vw',
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (!confirmed) return;
      const call$: Observable<void> = config.provider === 'JETBACKUP'
        ? this.svc.deleteJetbackupConfig(config.id)
        : config.provider === 'ACRONIS'
          ? this.svc.deleteAcronisConfig(config.id)
          : this.svc.deleteConfig(config.id);
      call$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.configs = this.configs.filter(c => !(c.provider === config.provider && c.id === config.id));
        },
        error: () => this.toast.error('No se pudo eliminar la configuración.'),
      });
    });
  }

  private replace(updated: BackupConfig): void {
    this.configs = this.configs.map(c =>
      c.provider === updated.provider && c.id === updated.id ? updated : c,
    );
  }
}
