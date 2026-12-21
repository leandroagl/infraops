import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { InfraAsset } from '../../../../../core/models/infradoc.models';

/** Storage que viene de la ficha InfraDoc (no cambia mes a mes). null = carga manual de respaldo. */
export interface FixedStorage {
  driveBays: number | null;
  drives: number;
  /** Texto de InfraDoc ("2 x 1.8 TB"); null en logs guardados. */
  drivesText: string | null;
  /** Bruto informativo; null en logs guardados. */
  rawTb: number | null;
  usableTb: number;
  raid: string | null;
}

const GB_PER_TB = 1024;

@Component({
    selector: 'app-qnap-device-card',
    templateUrl: './qnap-device-card.component.html',
    styleUrl: './qnap-device-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class QnapDeviceCardComponent {
  @Input() device!: InfraAsset;
  @Input() group!: FormGroup;
  @Input() readOnly = false;
  @Input() fixedStorage: FixedStorage | null = null;
  /** Ficha InfraDoc cargando: todavía no se sabe si hace falta la carga manual. */
  @Input() storageLoading = false;

  get deviceLabel(): string {
    const parts = [this.device.make, this.device.model].filter(Boolean);
    return parts.length ? parts.join(' ') : this.device.name;
  }

  get spaceRatio(): number {
    const v = this.group.value;
    const total = this.fixedStorage
      ? this.fixedStorage.usableTb * GB_PER_TB
      : Number(v.totalSpaceGB) * (v.totalSpaceUnit === 'TB' ? GB_PER_TB : 1);
    const used  = Number(v.usedSpaceGB)  * (v.usedSpaceUnit  === 'TB' ? GB_PER_TB : 1);
    return total ? (used / total) * 100 : 0;
  }

  get cardHealth(): 'ok' | 'warn' | 'crit' {
    const v = this.group.value;
    const ratio = this.spaceRatio;
    if (v.disksWithError?.length || v.raidStatus === 'failed' || ratio > 85) return 'crit';
    if (v.raidStatus === 'degraded' || ratio > 70) return 'warn';
    return 'ok';
  }

  get diskSlotOptions(): string[] {
    const count = this.fixedStorage?.drives ?? Number(this.group.get('diskCount')?.value);
    if (!count || isNaN(count) || count <= 0) return [];
    return Array.from({ length: count }, (_, k) => `Disk ${k + 1}`);
  }

  /** Campos manuales de respaldo: sin storage de InfraDoc y con la ficha ya resuelta. */
  get showManualStorage(): boolean {
    return !this.fixedStorage && !this.storageLoading;
  }

  get firmwareUpdated(): boolean {
    return this.group.get('firmwareUpdated')?.value === true;
  }

  raidBadgeClass(): string {
    const v = this.group.get('raidStatus')?.value;
    if (!v || v === 'ok')       return 'badge--ok';
    if (v === 'degraded')       return 'badge--warn';
    if (v === 'failed')         return 'badge--crit';
    return 'badge--neutral';
  }

  raidBadgeLabel(): string {
    const v = this.group.get('raidStatus')?.value;
    const prefix = this.fixedStorage?.raid ? this.fixedStorage.raid : 'RAID';
    if (!v || v === 'ok')       return `${prefix}: OK`;
    if (v === 'degraded')       return `${prefix}: Degradado`;
    if (v === 'failed')         return `${prefix}: Error`;
    return `${prefix}: —`;
  }

  selectClass(value: string): string {
    if (!value || value === 'ok') return 'qdc-sel--ok';
    if (value === 'degraded')     return 'qdc-sel--warn';
    if (value === 'failed')       return 'qdc-sel--crit';
    return '';
  }

  metricClass(value: number, warnThreshold: number, critThreshold: number): string {
    if (!value || isNaN(value))         return '';
    if (value >= critThreshold)         return 'qdc-metric--crit';
    if (value >= warnThreshold)         return 'qdc-metric--warn';
    return 'qdc-metric--ok';
  }
}
