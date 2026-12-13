import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormArray, FormBuilder, FormGroup } from '@angular/forms';
import { UPS_DOC_FIELDS, UpsAsset, UpsDocField } from '../../../../core/models/infradoc.models';
import { CardState } from '../../../../shared/components/card-shell/card-shell.component';
import {
  UpsControlPayload,
  UpsDocCheckEntry,
  UpsUnitEntry,
} from '../../../../core/models/maintenance-log.models';

/** Etiquetas de la ficha InfraDoc de UPS, en el orden del mínimo documentable. */
export const UPS_DOC_LABELS: Record<UpsDocField, string> = {
  make:             'Marca',
  model:            'Modelo',
  serial:           'N° de serie',
  purchaseDate:     'Compra',
  va:               'Capacidad (VA)',
  watts:            'Output (W)',
  outlets:          'Bocas',
  batteryInstalled: 'Batería instalada',
  batteryReplace:   'Reemplazo de batería',
  ip:               'IP',
  mac:              'MAC',
};

const DATE_FIELDS: UpsDocField[] = ['purchaseDate', 'batteryInstalled', 'batteryReplace'];
const MONO_FIELDS: UpsDocField[] = ['serial', 'va', 'watts', 'outlets', 'ip', 'mac', ...DATE_FIELDS];

export interface UpsDocRow {
  field: UpsDocField;
  label: string;
  value: string | null;
  mono: boolean;
}

@Component({
  selector: 'app-ups-control-form',
  templateUrl: './ups-control-form.component.html',
  styleUrl: './ups-control-form.component.scss',
})
export class UpsControlFormComponent implements OnChanges {
  @Input() units: UpsAsset[] = [];
  @Input() existingPayload?: UpsControlPayload;
  @Input() readOnly = false;

  @Output() requestComplete = new EventEmitter<UpsControlPayload>();
  @Output() requestSave     = new EventEmitter<UpsControlPayload>();
  @Output() requestNotDone  = new EventEmitter<void>();

  form!: FormGroup;

  /** assetIds con la ficha InfraDoc abierta (cerrada por defecto). */
  docOpen = new Set<number>();

  constructor(private fb: FormBuilder) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['units']) {
      this.buildForm();
      if (this.existingPayload) {
        this.patchFromPayload(this.existingPayload);
      }
      this.applyReadOnly();
    } else if (changes['existingPayload'] && this.existingPayload && this.form) {
      this.patchFromPayload(this.existingPayload);
    } else if (changes['readOnly'] && this.form) {
      this.applyReadOnly();
    }
  }

  get unitRows(): FormArray {
    return this.form.get('unitRows') as FormArray;
  }

  // ── Salud de la card (guía visual; los desvíos reales los evalúa el backend) ─
  cardHealth(i: number): 'ok' | 'warn' | 'crit' {
    const v = this.unitRows.at(i)?.value ?? {};
    if (
      v.batteryState === 'replace' ||
      v.alarmsPresent === true ||
      v.loadState === 'overloaded' ||
      v.commState === 'down'
    ) {
      return 'crit';
    }
    if (v.batteryState === 'degraded') return 'warn';
    return 'ok';
  }

  private hasData(i: number): boolean {
    const v = this.unitRows.at(i)?.value ?? {};
    return (
      v.batteryState != null ||
      v.alarmsPresent != null ||
      v.loadState != null ||
      v.commState != null
    );
  }

  /** Estado de la card: info (gris) mientras la fila está vacía. */
  cardState(i: number): CardState {
    return this.hasData(i) ? this.cardHealth(i) : 'info';
  }

  statusBadgeClass(i: number): string {
    if (!this.hasData(i)) return 'badge--neutral';
    return `badge--${this.cardHealth(i)}`;
  }

  statusBadgeLabel(i: number): string {
    if (!this.hasData(i)) return 'Sin datos';
    const health = this.cardHealth(i);
    if (health === 'crit') return 'Crítico';
    if (health === 'warn') return 'Revisar';
    return 'OK';
  }

  // ── Referencia de InfraDoc (solo lectura) ───────────────────────────────────
  batteryInstalledLabel(unit: UpsAsset): string {
    if (!unit.batteryInstalled) return 'sin fecha';
    return unit.batteryInstalled.slice(0, 10).split('-').reverse().join('/');
  }

  capacityLabel(unit: UpsAsset): string {
    const parts: string[] = [];
    if (unit.va !== null) parts.push(`${unit.va} VA`);
    if (unit.watts !== null) parts.push(`${unit.watts} W`);
    return parts.length ? parts.join(' · ') : 'capacidad s/d';
  }

  // ── Identificación y ficha InfraDoc ─────────────────────────────────────────
  /** "marca · modelo · serie · IP", omitiendo lo no cargado. '' si no hay nada. */
  identityLine(unit: UpsAsset): string {
    return [unit.make, unit.model, unit.serial, unit.ip].filter(v => !!v).join(' · ');
  }

  /**
   * Faltantes para el chip de la card. En solo lectura, los guardados al cerrar (como doc_gap_count);
   * null si el log no tiene docCheck. En edición, los en vivo.
   */
  gapCountFor(unit: UpsAsset): number | null {
    if (!this.readOnly) return unit.missing.length;
    const saved = this.existingPayload?.docCheck?.find(d => d.assetId === unit.assetId);
    return saved ? saved.missing.length : null;
  }

  toggleDoc(assetId: number): void {
    if (this.docOpen.has(assetId)) this.docOpen.delete(assetId);
    else this.docOpen.add(assetId);
  }

  docRows(unit: UpsAsset): UpsDocRow[] {
    return UPS_DOC_FIELDS.map(field => {
      const raw = unit[field];
      let value = raw === null || raw === '' ? null : String(raw);
      if (value !== null && DATE_FIELDS.includes(field)) value = this.formatDate(value);
      return {
        field,
        label: UPS_DOC_LABELS[field],
        value,
        mono: MONO_FIELDS.includes(field),
      };
    });
  }

  private formatDate(value: string): string {
    return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split('-').reverse().join('/') : value;
  }

  // ── Payload ─────────────────────────────────────────────────────────────────
  buildPayload(): UpsControlPayload {
    const raw = this.form.getRawValue() as {
      unitRows: Array<Record<string, unknown>>;
      notes: string;
    };

    const units: UpsUnitEntry[] = this.units.map((asset, i) => {
      const row = raw.unitRows[i] ?? {};
      return {
        infradocAssetId: asset.assetId,
        name:            asset.name,
        batteryInstalled: asset.batteryInstalled,
        batteryState:    (row['batteryState'] as UpsUnitEntry['batteryState']) ?? null,
        alarmsPresent:   (row['alarmsPresent'] as boolean | null) ?? null,
        alarmsText:      this.toText(row['alarmsText']),
        loadState:       (row['loadState'] as UpsUnitEntry['loadState']) ?? null,
        commState:       (row['commState'] as UpsUnitEntry['commState']) ?? null,
        notes:           this.toText(row['notes']) ?? undefined,
      };
    });

    const payload: UpsControlPayload = {
      type: 'UPS_CONTROL',
      units,
      notes: this.toText(raw.notes) ?? undefined,
    };

    // Ficha InfraDoc al momento del control: solo claves y códigos (regla 3).
    // Sin units (InfraDoc no respondió) no se manda: un [] pisaría doc_gap_count con 0.
    if (this.units.length) {
      const checkedAt = new Date().toISOString();
      payload.docCheck = this.units.map((asset): UpsDocCheckEntry => ({
        assetId:  asset.assetId,
        name:     asset.name,
        missing:  [...asset.missing],
        warnings: [...asset.warnings],
        checkedAt,
      }));
    }
    return payload;
  }

  submit(): void {
    this.requestComplete.emit(this.buildPayload());
  }

  save(): void {
    this.requestSave.emit(this.buildPayload());
  }

  submitNotDone(): void {
    this.requestNotDone.emit();
  }

  // ── Internos ──────────────────────────────────────────────────────────────────
  private buildForm(): void {
    this.form = this.fb.group({
      unitRows: this.fb.array(
        this.units.map(() =>
          this.fb.group({
            batteryState:  [null as UpsUnitEntry['batteryState']],
            alarmsPresent: [null as boolean | null],
            alarmsText:    [''],
            loadState:     [null as UpsUnitEntry['loadState']],
            commState:     [null as UpsUnitEntry['commState']],
            notes:         [''],
          })
        )
      ),
      notes: [''],
    });
  }

  private patchFromPayload(payload: UpsControlPayload): void {
    (payload.units ?? []).forEach(entry => {
      const idx = this.units.findIndex(u => u.assetId === entry.infradocAssetId);
      if (idx === -1) return;
      this.unitRows.at(idx).patchValue({
        batteryState:  entry.batteryState,
        alarmsPresent: entry.alarmsPresent,
        alarmsText:    entry.alarmsText ?? '',
        loadState:     entry.loadState,
        commState:     entry.commState,
        notes:         entry.notes ?? '',
      }, { emitEvent: false });
    });
    this.form.patchValue({ notes: payload.notes ?? '' }, { emitEvent: false });
  }

  private applyReadOnly(): void {
    if (!this.form) return;
    if (this.readOnly) {
      this.form.disable({ emitEvent: false });
    } else {
      this.form.enable({ emitEvent: false });
    }
  }

  private toText(value: unknown): string | null {
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
  }
}
