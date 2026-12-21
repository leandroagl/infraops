import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { InfraAsset } from '../../../../../core/models/infradoc.models';
import { VmwareHealthResult } from '../../../../../core/models/maintenance-log.models';
import { resolveVmwareUri } from '../../../utils/vmware-uri';
import { CardState } from '../../../../../shared/components/card-shell/card-shell.component';

@Component({
    selector: 'app-esxi-host-card',
    templateUrl: './esxi-host-card.component.html',
    styleUrl: './esxi-host-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class EsxiHostCardComponent {
  @Input() host!: InfraAsset;
  @Input() result: VmwareHealthResult | null = null;
  @Input() loading = false;
  @Input() error: string | null = null;
  @Input() readOnly = false;
  @Output() runCheck = new EventEmitter<void>();

  get vmwareUri(): string | null {
    return resolveVmwareUri(this.host);
  }

  get canRun(): boolean {
    return !!this.vmwareUri && !this.loading && !this.readOnly;
  }

  /** Mismos umbrales que los colores de métricas y badges de la card. */
  get cardState(): CardState {
    if (this.error && !this.result) return 'err';
    const r = this.result;
    if (!r) return 'info';
    const dsCls = r.datastores.map(d => this.datastoreClass(d.usedPct, d.accessible));
    const snapCls = (r.vms.snapshots ?? []).map(sn => this.snapshotClass(sn.oldestDays));
    if (
      r.host.overallStatus === 'red' || r.host.hardwareAlerts.length ||
      r.host.cpuUsagePct > 80 || r.host.memUsagePct > 85 ||
      dsCls.includes('metric--crit') || snapCls.includes('badge--crit') ||
      r.network.vswitchErrors.length
    ) return 'crit';
    if (
      r.host.overallStatus === 'yellow' ||
      r.host.cpuUsagePct > 60 || r.host.memUsagePct > 70 ||
      dsCls.includes('metric--warn') || snapCls.includes('badge--warn') ||
      r.network.nicsFailed.length
    ) return 'warn';
    return 'ok';
  }

  onRunClick(): void {
    if (this.vmwareUri) this.runCheck.emit();
  }

  statusBadgeClass(status: 'green' | 'yellow' | 'red'): string {
    if (status === 'red')    return 'badge--crit';
    if (status === 'yellow') return 'badge--warn';
    return 'badge--ok';
  }

  datastoreClass(usedPct: number, accessible: boolean): string {
    if (!accessible)     return 'metric--crit';
    if (usedPct > 85)    return 'metric--crit';
    if (usedPct > 70)    return 'metric--warn';
    return 'metric--ok';
  }

  snapshotClass(oldestDays: number): string {
    if (oldestDays > 90) return 'badge--crit';
    if (oldestDays > 30) return 'badge--warn';
    return 'badge--ok';
  }
}
