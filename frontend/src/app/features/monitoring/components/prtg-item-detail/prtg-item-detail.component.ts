import { Component, DestroyRef, Input, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MonitoringItem, PrtgItemDetail } from '../../../../core/models/monitoring.models';
import { AuthService } from '../../../../core/services/auth.service';
import { MonitoringService } from '../../../../core/services/monitoring.service';
import { MonitoringStore } from '../../../../core/services/monitoring-store.service';
import { PrtgService } from '../../../../core/services/prtg.service';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { ToastService } from '../../../../shared/components/toast/toast.service';

const STATE_LABEL: Record<PrtgItemDetail['state'], string | null> = {
  ACTIVE: null,
  RECOVERED: 'Recuperado · ticket abierto',
  TICKET_CLOSED: 'Ticket cerrado · sigue en alarma',
};

/** Detalle de un ítem de PRTG en el drawer de Monitoreo: dónde está la alarma, qué absorbe y silenciar. */
@Component({
    selector: 'app-prtg-item-detail',
    templateUrl: './prtg-item-detail.component.html',
    styleUrl: './prtg-item-detail.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class PrtgItemDetailComponent {
  @Input({ required: true }) item!: MonitoringItem;

  muting = false;
  unmuting = false;

  constructor(
    private readonly auth: AuthService,
    private readonly dialog: MatDialog,
    private readonly monitoring: MonitoringService,
    private readonly prtg: PrtgService,
    private readonly store: MonitoringStore,
    private readonly toast: ToastService,
    private readonly destroyRef: DestroyRef,
  ) {}

  get d(): PrtgItemDetail { return this.item.detail as PrtgItemDetail; }
  get stateLabel(): string | null { return STATE_LABEL[this.d.state]; }

  /** Solo ADMIN/TL, y solo sobre un sensor concreto (los ítems de equipo/probe no tienen sensor propio). */
  get canMute(): boolean {
    return this.canManageMute && !this.d.muted;
  }

  /** Mismo permiso que silenciar, sobre un sensor ya silenciado. */
  get canUnmute(): boolean {
    return this.canManageMute && this.d.muted;
  }

  private get canManageMute(): boolean {
    const role = this.auth.getCurrentUser()?.role;
    return (role === 'ADMIN' || role === 'TL') && this.d.sensorObjid !== null;
  }

  muteSensor(): void {
    const d = this.d;
    if (d.sensorObjid === null || this.muting) return;
    const sensorObjid = d.sensorObjid;
    const sensorName = d.sensorName ?? String(sensorObjid);
    const deviceName = d.deviceName ?? '';
    const itemId = this.item.id;
    this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Silenciar sensor',
        subtitle: `${sensorName} · ${deviceName}`,
        message: 'El sensor sigue visible en Monitoreo, pero no abre tickets. Se puede deshacer con "Quitar silencio" '
          + 'desde este mismo panel o desde Admin → PRTG.',
        confirmLabel: 'Silenciar',
        intent: 'warn',
      },
      panelClass: 'dlg-sm', maxWidth: '92vw',
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (!confirmed) return;
      this.muting = true;
      this.monitoring.mutePrtgSensor({ sensorObjid, sensorName, deviceName }).subscribe({
        next: () => {
          this.muting = false;
          this.store.setMuted(itemId);
          this.toast.ok(`Sensor silenciado · ${sensorName}`);
        },
        error: (err: { error?: { message?: string } }) => {
          this.muting = false;
          this.toast.error(err?.error?.message ?? 'No se pudo silenciar el sensor');
        },
      });
    });
  }

  unmuteSensor(): void {
    const sensorObjid = this.d.sensorObjid;
    if (sensorObjid === null || this.unmuting) return;
    const sensorName = this.d.sensorName ?? String(sensorObjid);
    const itemId = this.item.id;
    this.unmuting = true;
    this.prtg.deleteMute(sensorObjid).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.unmuting = false;
        this.store.setMuted(itemId, false);
        this.toast.ok(`Silencio quitado · ${sensorName}`);
      },
      error: (err: { error?: { message?: string } }) => {
        this.unmuting = false;
        this.toast.error(err?.error?.message ?? 'No se pudo quitar el silencio');
      },
    });
  }
}
