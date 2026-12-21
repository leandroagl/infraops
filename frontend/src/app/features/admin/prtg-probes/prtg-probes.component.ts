import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { PrtgService } from '../../../core/services/prtg.service';
import { ClientsService } from '../../../core/services/clients.service';
import { PrtgProbeDialogComponent } from './prtg-probe-dialog/prtg-probe-dialog.component';
import type { PrtgProbeDialogData } from './prtg-probe-dialog/prtg-probe-dialog.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import type { PrtgMute, PrtgProbeMapping } from '../../../core/models/prtg.models';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { matchesSearch } from '../../../shared/utils/search';
import { ListPrefs, SortDir, sortByName } from '../../../shared/utils/list-prefs';
import { expandCollapse, listHost, listItem } from '../../../shared/animations/motion';

export const PRTG_PREFS_KEY = 'infraops.admin.prtg-probes';
const GROUP_KEY = 'PRTG';
const MUTES_KEY = 'MUTES';

type ApiError = { error?: { message?: string } };

/** Admin → PRTG: probe → cliente (auto-ticket por probe) y sensores silenciados. Formato dr-* (ver _admin-list). */
@Component({
    selector: 'app-prtg-probes',
    templateUrl: './prtg-probes.component.html',
    styleUrl: './prtg-probes.component.scss',
    animations: [expandCollapse, listHost, listItem],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class PrtgProbesComponent implements OnInit {
  probes: PrtgProbeMapping[] = [];
  mutes: PrtgMute[] = [];
  private clientNames = new Map<string, string>();
  loading = false;
  loadError = false;
  saved = false;
  search = '';
  readonly prefs = new ListPrefs(PRTG_PREFS_KEY);
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly svc: PrtgService,
    private readonly clientsSvc: ClientsService,
    private readonly dialog: MatDialog,
    private readonly toast: ToastService,
  ) {}

  clientName(id: string): string { return this.clientNames.get(id) ?? '—'; }

  get filtered(): PrtgProbeMapping[] {
    const rows = this.probes.filter(p => matchesSearch(this.search, this.clientName(p.clientId), p.probeName));
    return sortByName(rows, p => this.clientName(p.clientId), this.prefs.sortDir);
  }

  get isOpen(): boolean { return !!this.search.trim() || !this.prefs.isCollapsed(GROUP_KEY); }
  get isMutesOpen(): boolean { return !this.prefs.isCollapsed(MUTES_KEY); }
  toggleGroup(): void { this.prefs.toggleCollapsed(GROUP_KEY); }
  toggleMutes(): void { this.prefs.toggleCollapsed(MUTES_KEY); }
  onSortChange(dir: SortDir): void { this.prefs.setSort(dir); }

  get autoCount(): number { return this.probes.filter(p => p.autoTicket).length; }

  get summary() {
    return {
      probes: this.probes.length,
      clients: new Set(this.probes.map(p => p.clientId)).size,
      muted: this.mutes.length,
    };
  }

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading = true;
    this.loadError = false;
    this.clientsSvc.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: all => { this.clientNames = new Map(all.map(c => [c.id, c.name])); },
      error: () => { /* los nombres caen a "—"; el error relevante es el de probes */ },
    });
    this.svc.getMutes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: mutes => { this.mutes = mutes; },
      error: () => { this.toast.error('No se pudieron cargar los sensores silenciados'); },
    });
    this.svc.getProbes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: probes => { this.probes = probes; this.loading = false; },
      error: () => { this.loading = false; this.loadError = true; },
    });
  }

  trackProbe = (_: number, p: PrtgProbeMapping): string => p.id;
  trackMute = (_: number, m: PrtgMute): number => m.sensorObjid;

  openDialog(): void {
    const data: PrtgProbeDialogData = { mappedObjids: this.probes.map(p => p.probeObjid) };
    this.dialog.open(PrtgProbeDialogComponent, { data, panelClass: 'dlg-md', maxWidth: '92vw' })
      .afterClosed().pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((created: PrtgProbeMapping | null) => {
        if (created) this.probes = [...this.probes, created];
      });
  }

  deleteProbe(p: PrtgProbeMapping): void {
    this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Eliminar probe', message: `¿Quitar el probe "${p.probeName}" del cliente ${this.clientName(p.clientId)}?` },
      panelClass: 'dlg-sm', maxWidth: '92vw',
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (!confirmed) return;
      this.svc.deleteProbe(p.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => { this.probes = this.probes.filter(x => x.id !== p.id); this.toast.ok('Probe eliminado'); },
        error: (err: ApiError) => this.toast.error(err?.error?.message ?? 'Error al eliminar el probe'),
      });
    });
  }

  /** Auto-ticket inline con actualización optimista; si falla, vuelve atrás. */
  toggleAutoTicket(p: PrtgProbeMapping, autoTicket: boolean): void {
    this.replace({ ...p, autoTicket });
    this.svc.updateProbe(p.id, { autoTicket }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.saved = true; },
      error: (err: ApiError) => {
        this.replace(p);
        this.saved = false;
        this.toast.error(err?.error?.message ?? 'No se pudo guardar el cambio.');
      },
    });
  }

  unmute(m: PrtgMute): void {
    this.svc.deleteMute(m.sensorObjid).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.mutes = this.mutes.filter(x => x.sensorObjid !== m.sensorObjid);
        this.toast.ok('Silencio quitado');
      },
      error: (err: ApiError) => this.toast.error(err?.error?.message ?? 'No se pudo quitar el silencio'),
    });
  }

  private replace(updated: PrtgProbeMapping): void {
    this.probes = this.probes.map(p => (p.id === updated.id ? updated : p));
  }
}
