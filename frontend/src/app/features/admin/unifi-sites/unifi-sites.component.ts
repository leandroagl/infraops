import { Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { AlertsService } from '../../../core/services/alerts.service';
import { UnifiSiteDialogComponent } from './unifi-site-dialog/unifi-site-dialog.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import type { UnifiSiteConfig } from '../../../core/models/alerts.models';
import type { UnifiSiteDialogData } from './unifi-site-dialog/unifi-site-dialog.component';
import { ToastService } from '../../../shared/components/toast/toast.service';

@Component({
  selector: 'app-unifi-sites',
  templateUrl: './unifi-sites.component.html',
  styleUrl: './unifi-sites.component.scss',
})
export class UnifiSitesComponent implements OnInit {
  sites: UnifiSiteConfig[] = [];
  loadingSites = false;
  readonly siteCols = ['clientName', 'siteName', 'isEnabled', 'actions'];
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly svc: AlertsService,
    private readonly dialog: MatDialog,
    private readonly toast: ToastService,
  ) {}

  ngOnInit(): void { this.loadSites(); }

  loadSites(): void {
    this.loadingSites = true;
    this.svc.getSites().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: sites => { this.sites = sites; this.loadingSites = false; },
      error: () => { this.loadingSites = false; },
    });
  }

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
      data: { title: 'Eliminar site', message: `¿Eliminar el site "${site.siteName}" del cliente ${site.clientName}?` },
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

  toggleEnabled(site: UnifiSiteConfig): void {
    this.svc.updateSite(site.id, { isEnabled: !site.isEnabled })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: updated => {
          const idx = this.sites.findIndex(s => s.id === site.id);
          if (idx !== -1) this.sites[idx] = { ...this.sites[idx], isEnabled: updated.isEnabled };
        },
      });
  }
}
