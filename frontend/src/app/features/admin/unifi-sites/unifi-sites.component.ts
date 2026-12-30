import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { AlertsService } from '../../../core/services/alerts.service';
import { UnifiSiteDialogComponent } from './unifi-site-dialog/unifi-site-dialog.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import type { UnifiSiteConfig } from '../../../core/models/alerts.models';
import type { UnifiSiteDialogData } from './unifi-site-dialog/unifi-site-dialog.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { matchesSearch } from '../../../shared/utils/search';
import { ListPrefs, SortDir, sortByName } from '../../../shared/utils/list-prefs';
import { expandCollapse, listHost, listItem } from '../../../shared/animations/motion';

export const UNIFI_PREFS_KEY = 'infraops.admin.unifi-sites';
const GROUP_KEY = 'UNIFI';

/** Admin → Sites UniFi: un grupo con una fila por site, formato dr-* (ver _admin-list). */
@Component({
    selector: 'app-unifi-sites',
    templateUrl: './unifi-sites.component.html',
    styleUrl: './unifi-sites.component.scss',
    animations: [expandCollapse, listHost, listItem],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class UnifiSitesComponent implements OnInit {
  sites: UnifiSiteConfig[] = [];
  loadingSites = false;
  loadError = false;
  saved = false;
  search = '';
  /** Orden por nombre y card colapsada, recordados en localStorage. */
  readonly prefs = new ListPrefs(UNIFI_PREFS_KEY);
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly svc: AlertsService,
    private readonly dialog: MatDialog,
    private readonly toast: ToastService,
  ) {}

  get filtered(): UnifiSiteConfig[] {
    const rows = this.sites.filter(s => matchesSearch(this.search, s.clientName, s.siteName, s.siteId));
    return sortByName(rows, s => s.clientName, this.prefs.sortDir);
  }

  /** Con búsqueda activa la card se muestra abierta, para ver los resultados. */
  get isOpen(): boolean {
    return !!this.search.trim() || !this.prefs.isCollapsed(GROUP_KEY);
  }

  toggleGroup(): void {
    this.prefs.toggleCollapsed(GROUP_KEY);
  }

  onSortChange(dir: SortDir): void {
    this.prefs.setSort(dir);
  }

  get enabledCount(): number {
    return this.sites.filter(s => s.isEnabled).length;
  }

  get summary() {
    return {
      sites: this.sites.length,
      clients: new Set(this.sites.map(s => s.clientId)).size,
      disabled: this.sites.length - this.enabledCount,
    };
  }

  ngOnInit(): void { this.loadSites(); }

  loadSites(): void {
    this.loadingSites = true;
    this.loadError = false;
    this.svc.getSites().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: sites => { this.sites = sites; this.loadingSites = false; },
      error: () => { this.loadingSites = false; this.loadError = true; },
    });
  }

  trackSite = (_: number, s: UnifiSiteConfig): string => s.id;

  openSiteDialog(site?: UnifiSiteConfig): void {
    const dialogData: UnifiSiteDialogData = {
      site: site ?? null,
      configuredSiteIds: this.sites.map(s => s.siteId),
    };
    this.dialog.open(UnifiSiteDialogComponent, { data: dialogData, panelClass: 'dlg-md', maxWidth: '92vw' })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result: UnifiSiteConfig[] | null) => {
        if (!result?.length) return;
        if (site) {
          const updated = result[0];
          this.sites = this.sites.map(s => s.id === site.id ? updated : s);
        } else {
          this.sites = [...this.sites, ...result];
        }
      });
  }

  deleteSite(site: UnifiSiteConfig): void {
    this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Eliminar site', message: `¿Eliminar el site "${site.siteName ?? site.siteId}" del cliente ${site.clientName}?` },
      panelClass: 'dlg-sm', maxWidth: '92vw',
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (!confirmed) return;
      this.svc.deleteSite(site.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.sites = this.sites.filter(s => s.id !== site.id);
          this.toast.ok('Site eliminado');
        },
        error: () => this.toast.error('Error al eliminar el site'),
      });
    });
  }

  /** Habilita/deshabilita inline con actualización optimista; si falla, vuelve atrás. */
  toggleEnabled(site: UnifiSiteConfig, isEnabled: boolean): void {
    this.replace({ ...site, isEnabled });
    this.svc.updateSite(site.id, { isEnabled })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => { this.saved = true; },
        error: (err: { error?: { message?: string } }) => {
          this.replace(site);
          this.saved = false;
          this.toast.error(err?.error?.message ?? 'No se pudo guardar el cambio.');
        },
      });
  }

  private replace(updated: UnifiSiteConfig): void {
    this.sites = this.sites.map(s => (s.id === updated.id ? updated : s));
  }
}
