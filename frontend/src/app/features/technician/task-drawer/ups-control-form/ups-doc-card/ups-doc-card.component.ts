import { Component, Input, OnChanges, SimpleChanges, ChangeDetectionStrategy } from '@angular/core';
import { UpsAsset, UpsDocField } from '../../../../../core/models/infradoc.models';
import { UpsDocCheckEntry } from '../../../../../core/models/maintenance-log.models';

/** Etiquetas de la ficha InfraDoc de UPS (chips de faltantes guardados). */
const FIELD_LABELS: Record<UpsDocField, string> = {
  make: 'Marca', model: 'Modelo', serial: 'Serie', purchaseDate: 'Compra',
  va: 'VA', watts: 'W', outlets: 'Bocas',
  batteryInstalled: 'Batería instalada', batteryReplace: 'Reemplazo de batería',
  ip: 'IP', mac: 'MAC',
};

/** Ficha InfraDoc de una UPS — mismo formato que la de NAS (app-nas-doc-card). */
@Component({
    selector: 'app-ups-doc-card',
    templateUrl: './ups-doc-card.component.html',
    styleUrl: './ups-doc-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class UpsDocCardComponent implements OnChanges {
  @Input() unit!: UpsAsset;
  @Input() saved: UpsDocCheckEntry | null = null;
  @Input() readOnly = false;

  expanded = false;
  private initialized = false;

  ngOnChanges(changes: SimpleChanges): void {
    // La ficha incompleta arranca abierta; la completa, colapsada. Después decide el técnico.
    if (!this.initialized && (changes['unit'] || changes['saved']) && this.unit) {
      this.expanded = (this.gapCount ?? 0) > 0;
      this.initialized = true;
    }
  }

  get isSavedView(): boolean {
    return this.readOnly && !!this.saved;
  }

  /** En solo lectura, lo guardado al cerrar (null en logs viejos sin docCheck); en edición, en vivo. */
  get gapCount(): number | null {
    if (this.isSavedView) return this.saved!.missing.length;
    if (this.readOnly) return null;
    return this.unit.missing.length;
  }

  get batteryReplaceDue(): boolean {
    const warnings = this.isSavedView ? this.saved!.warnings : this.unit.warnings;
    return warnings.includes('BATTERY_REPLACE_DUE');
  }

  isMissing(field: UpsDocField): boolean {
    return this.unit.missing.includes(field);
  }

  label(key: string): string {
    return FIELD_LABELS[key as UpsDocField] ?? key;
  }

  date(value: string | null): string | null {
    if (!value) return null;
    return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split('-').reverse().join('/') : value;
  }

  withUnit(value: number | null, unit: string): string | null {
    return value === null ? null : `${value} ${unit}`;
  }
}
