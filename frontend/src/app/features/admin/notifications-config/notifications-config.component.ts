import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Subscription, forkJoin } from 'rxjs';
import { IntegrationConfigService, HelpdeskTeamDto } from '../../../core/services/integration-config.service';
import { NotificationsService } from '../../../core/services/notifications.service';
import { ExpirationType, ExpirationTypeConfigEntry } from '../../../core/models/notification.models';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { NotificationsTypeEditDialogComponent } from './type-edit-dialog/notifications-type-edit-dialog.component';
import { formatMinutes } from '../../../shared/utils/time-format';
import { expirationTypeLabel } from '../../../shared/utils/task-labels';

type ConfigRow = ExpirationTypeConfigEntry & { type: ExpirationType };

/** Solo los campos que acepta el PATCH (la fila trae además type y autoTicketSince). */
function toEntry(row: ExpirationTypeConfigEntry): ExpirationTypeConfigEntry {
  return {
    enabled: row.enabled, helpdeskTeamId: row.helpdeskTeamId, daysAhead: row.daysAhead, tagIds: row.tagIds,
    taskName: row.taskName ?? null, defaultTimeMinutes: row.defaultTimeMinutes ?? null,
    ticketDescription: row.ticketDescription ?? null, timesheetDescription: row.timesheetDescription ?? null,
  };
}

const TYPE_COLOR: Record<ExpirationType, string> = {
  asset_warranty: 'var(--srv)',
  certificate:    'var(--bkp)',
  domain:         'var(--accent)',
  software:       'var(--win)',
  service_review: 'var(--purple)',
};

/**
 * Admin → Monitoreo → Vencimientos: una fila por tipo con el formato de las reglas de Backups/Red.
 * Toggle, días y equipo se guardan al cambiar; el resto (tiempo, tags, textos) va en el popup.
 * Un cambio rechazado no toca `configs`: el template resincroniza el control con la fila vigente.
 */
@Component({
    selector: 'app-notifications-config',
    templateUrl: './notifications-config.component.html',
    styleUrl: './notifications-config.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class NotificationsConfigComponent implements OnInit, OnDestroy {
  configs: ConfigRow[] = [];
  teams: HelpdeskTeamDto[] = [];
  loading = true;
  loadError = false;
  saved = false;

  private loadSub?: Subscription;

  constructor(
    private readonly svc: IntegrationConfigService,
    private readonly notifications: NotificationsService,
    private readonly toast: ToastService,
    private readonly dialog: MatDialog,
  ) {}

  get activeCount(): number {
    return this.configs.filter(c => c.enabled).length;
  }

  ngOnInit(): void {
    this.loading = true;
    this.loadError = false;
    this.loadSub?.unsubscribe();
    this.loadSub = forkJoin({
      configs: this.notifications.getTypeConfigs(),
      teams: this.svc.getHelpdeskTeams(),
    }).subscribe({
      next: ({ configs, teams }) => {
        this.teams = teams;
        this.configs = configs;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.loadError = true;
      },
    });
  }

  ngOnDestroy(): void {
    this.loadSub?.unsubscribe();
  }

  trackType = (_: number, row: ConfigRow): ExpirationType => row.type;

  onToggle(row: ConfigRow, enabled: boolean): void {
    if (enabled && row.helpdeskTeamId == null) {
      this.toast.warn(`Elegí un equipo de Odoo antes de activar ${this.typeLabel(row.type)}`);
      return;
    }
    this.persist(row, { enabled });
  }

  onTeamChange(row: ConfigRow, helpdeskTeamId: number | null): void {
    if (helpdeskTeamId == null && row.enabled) {
      this.toast.warn(`${this.typeLabel(row.type)} está activo: necesita un equipo de Odoo`);
      return;
    }
    this.persist(row, { helpdeskTeamId });
  }

  onDaysChange(row: ConfigRow, raw: string): void {
    const daysAhead = Number(raw);
    if (!Number.isInteger(daysAhead) || daysAhead < 1 || daysAhead === row.daysAhead) return;
    this.persist(row, { daysAhead });
  }

  openEdit(row: ConfigRow): void {
    this.dialog.open(NotificationsTypeEditDialogComponent, {
      data: { type: row.type, entry: row },
      panelClass: 'dlg-lg', maxWidth: '92vw',
    })
      .afterClosed()
      .subscribe((updated: ExpirationTypeConfigEntry | null) => {
        if (!updated) return;
        this.replaceRow({ type: row.type, ...updated });
        this.saved = true;
      });
  }

  hasCustomText(row: ExpirationTypeConfigEntry): boolean {
    return !!(row.taskName || row.ticketDescription || row.timesheetDescription);
  }

  typeColor(type: ExpirationType): string {
    return TYPE_COLOR[type];
  }

  typeLabel(type: ExpirationType): string {
    return expirationTypeLabel(type);
  }

  formatMinutes(minutes: number | null): string {
    return formatMinutes(minutes);
  }

  /** Actualización optimista de la fila; si falla, vuelve a la anterior. */
  private persist(row: ConfigRow, change: Partial<ExpirationTypeConfigEntry>): void {
    const type = row.type;
    const next: ExpirationTypeConfigEntry = { ...toEntry(row), ...change };
    this.replaceRow({ type, ...next });
    this.notifications.patchTypeConfig(type, next).subscribe({
      next: () => { this.saved = true; },
      error: (err: { error?: { message?: string } }) => {
        this.replaceRow(row);
        this.saved = false;
        this.toast.error(err?.error?.message ?? `No se pudo guardar ${this.typeLabel(type)}`);
      },
    });
  }

  private replaceRow(updated: ConfigRow): void {
    this.configs = this.configs.map(c => (c.type === updated.type ? updated : c));
  }
}
