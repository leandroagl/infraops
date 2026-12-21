import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ChangeDetectionStrategy
} from '@angular/core';
import { FormArray, FormBuilder, FormGroup } from '@angular/forms';
import { SecurityLicense } from '../../../../core/models/infradoc.models';
import { CardState } from '../../../../shared/components/card-shell/card-shell.component';
import {
  AvControlPayload,
  AvLicenseEntry,
} from '../../../../core/models/maintenance-log.models';

type UsageState = 'lo' | 'ok' | 'warn' | 'crit';

// Umbrales solo para la guía visual del formulario. Los desvíos reales se evalúan
// en el backend contra las reglas configuradas en Admin — acá no se crea ningún ticket.
const MAX_PCT = 100;
const MIN_PCT = 70;

@Component({
    selector: 'app-av-control-form',
    templateUrl: './av-control-form.component.html',
    styleUrl: './av-control-form.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AvControlFormComponent implements OnChanges {
  @Input() licenses: SecurityLicense[] = [];
  @Input() existingPayload?: AvControlPayload;
  @Input() readOnly = false;

  @Output() requestComplete = new EventEmitter<AvControlPayload>();
  @Output() requestSave     = new EventEmitter<AvControlPayload>();
  @Output() requestNotDone  = new EventEmitter<void>();

  form!: FormGroup;

  // La barra representa 0–100%: al llegar al 100% se llena por completo. El excedido
  // (>100%) se muestra con la barra llena en rojo + el texto del hint ("108% — excedido").
  readonly usageMarkMin = MIN_PCT;

  constructor(private fb: FormBuilder) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['licenses']) {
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

  get licenseRows(): FormArray {
    return this.form.get('licenseRows') as FormArray;
  }

  // ── Uso de licencias ──────────────────────────────────────────────────────────

  usagePct(i: number): number | null {
    const seats = this.licenses[i]?.seats ?? null;
    const devices = this.toCount(this.licenseRows.at(i).get('devicesInConsole')?.value);
    if (!seats || devices === null) return null;
    return Math.round((devices / seats) * 1000) / 10;
  }

  usageState(i: number): UsageState {
    return this.stateOf(this.usagePct(i));
  }

  usageHint(i: number): { text: string; cls: string } {
    const p = this.usagePct(i);
    if (p === null) return { text: 'cargá los equipos en consola', cls: 'is-lo' };
    if (p > MAX_PCT) return { text: `${p}% — excedido`, cls: 'is-crit' };
    if (p < MIN_PCT) return { text: `${p}% — ¿equipos sin proteger?`, cls: 'is-warn' };
    return { text: `${p}% ✓`, cls: 'is-ok' };
  }

  usageFillWidth(i: number): number {
    const p = this.usagePct(i);
    return p === null ? 0 : Math.min(p, 100);
  }

  isUserLicense(i: number): boolean {
    return (this.licenses[i]?.licenseType ?? '').toLowerCase() === 'user';
  }

  // ── Salud de la card (peor de las señales que ya muestra el resumen) ───────────

  cardHealth(i: number): 'ok' | 'warn' | 'crit' {
    if (this.usageState(i) === 'crit') return 'crit';
    const offline  = this.toCount(this.licenseRows.at(i).get('offlineDevices')?.value) ?? 0;
    const outdated = this.toCount(this.licenseRows.at(i).get('outdatedDevices')?.value) ?? 0;
    if (this.usageState(i) === 'warn' || offline > 0 || outdated > 0) return 'warn';
    return 'ok';
  }

  private hasData(i: number): boolean {
    const v = this.licenseRows.at(i)?.value ?? {};
    return (
      v.devicesInConsole != null ||
      v.offlineDevices != null ||
      v.outdatedDevices != null ||
      v.decommissionedRemoved != null ||
      v.quarantineCleaned != null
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

  // ── Coloreo de conteos ────────────────────────────────────────────────────────

  countClass(value: unknown, bad: string): string {
    const n = this.toCount(value);
    if (n === null) return '';
    return n > 0 ? bad : 'is-ok';
  }

  showOfflineHostnames(i: number): boolean {
    return (this.toCount(this.licenseRows.at(i).get('offlineDevices')?.value) ?? 0) > 0;
  }

  // ── Agregados (mismo cálculo que las señales de desvío del backend) ────────────

  maxUsagePct(): number | null {
    const values = this.allUsages();
    return values.length ? Math.max(...values) : null;
  }

  minUsagePct(): number | null {
    const values = this.allUsages();
    return values.length ? Math.min(...values) : null;
  }

  totalOffline(): number | null {
    return this.sumOf('offlineDevices');
  }

  totalOutdated(): number | null {
    return this.sumOf('outdatedDevices');
  }

  // ── Pills de resumen ──────────────────────────────────────────────────────────

  usagePill(): { text: string; cls: string } {
    const max = this.maxUsagePct();
    const min = this.minUsagePct();
    if (max === null || min === null) return { text: 'uso —', cls: 'p-neutral' };
    const text = max === min ? `uso ${max}%` : `uso ${min}–${max}%`;
    if (max > MAX_PCT) return { text, cls: 'p-crit' };
    if (min < MIN_PCT) return { text, cls: 'p-warn' };
    return { text, cls: 'p-ok' };
  }

  offlinePill(): { text: string; cls: string } {
    return this.countPill(this.totalOffline(), 'p-warn', 'sin reportar');
  }

  outdatedPill(): { text: string; cls: string } {
    return this.countPill(this.totalOutdated(), 'p-warn', 'desactualizados');
  }

  // ── Vencimiento (dato; alertas y tickets van por Monitoreo → Vencimientos) ───────────────

  expiryLabel(license: SecurityLicense): string {
    if (!license.expiresAt) return 'sin vencimiento';
    return `vence ${license.expiresAt.slice(0, 10).split('-').reverse().join('/')}`;
  }

  expiryClass(license: SecurityLicense): string {
    const days = this.daysUntil(license.expiresAt);
    if (days === null) return 'badge--neutral';
    if (days < 0) return 'badge--crit';
    if (days <= 30) return 'badge--warn';
    return 'badge--neutral';
  }

  // ── Payload ───────────────────────────────────────────────────────────────────

  buildPayload(): AvControlPayload {
    const raw = this.form.getRawValue() as {
      licenseRows: Array<Record<string, unknown>>;
      notes: string;
    };

    const licenses: AvLicenseEntry[] = this.licenses.map((lic, i) => {
      const row = raw.licenseRows[i] ?? {};
      return {
        infradocSoftwareId:     lic.infradocSoftwareId,
        productName:            lic.productName,
        licenseType:            lic.licenseType,
        seats:                  lic.seats,
        devicesInConsole:       this.toCount(row['devicesInConsole']),
        offlineDevices:         this.toCount(row['offlineDevices']),
        offlineHostnames:       this.toText(row['offlineHostnames']),
        decommissionedRemoved:  this.toCount(row['decommissionedRemoved']),
        outdatedDevices:        this.toCount(row['outdatedDevices']),
        quarantineCleaned:      this.toCount(row['quarantineCleaned']),
      };
    });

    return {
      type: 'AV_CONTROL',
      licenses,
      notes: this.toText(raw.notes) ?? undefined,
    };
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
      licenseRows: this.fb.array(
        this.licenses.map(() =>
          this.fb.group({
            offlineDevices:         [null as number | null],
            offlineHostnames:       [''],
            decommissionedRemoved:  [null as number | null],
            devicesInConsole:       [null as number | null],
            outdatedDevices:        [null as number | null],
            quarantineCleaned:      [null as number | null],
          })
        )
      ),
      notes: [''],
    });
  }

  private patchFromPayload(payload: AvControlPayload): void {
    (payload.licenses ?? []).forEach(entry => {
      const idx = this.licenses.findIndex(l => l.infradocSoftwareId === entry.infradocSoftwareId);
      if (idx === -1) return;
      this.licenseRows.at(idx).patchValue({
        offlineDevices:         entry.offlineDevices,
        offlineHostnames:       entry.offlineHostnames ?? '',
        decommissionedRemoved:  entry.decommissionedRemoved,
        devicesInConsole:       entry.devicesInConsole,
        outdatedDevices:        entry.outdatedDevices,
        quarantineCleaned:      entry.quarantineCleaned,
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

  private allUsages(): number[] {
    return this.licenses
      .map((_, i) => this.usagePct(i))
      .filter((p): p is number => p !== null);
  }

  private sumOf(control: string): number | null {
    const values = this.licenseRows.controls
      .map(row => this.toCount(row.get(control)?.value))
      .filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  }

  private countPill(total: number | null, bad: string, label: string): { text: string; cls: string } {
    if (total === null) return { text: `— ${label}`, cls: 'p-neutral' };
    return { text: `${total} ${label}`, cls: total > 0 ? bad : 'p-ok' };
  }

  private stateOf(p: number | null): UsageState {
    if (p === null) return 'lo';
    if (p > MAX_PCT) return 'crit';
    if (p < MIN_PCT) return 'warn';
    return 'ok';
  }

  private daysUntil(date: string | null): number | null {
    if (!date) return null;
    const target = new Date(date).getTime();
    if (Number.isNaN(target)) return null;
    return Math.round((target - Date.now()) / 86_400_000);
  }

  private toCount(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 ? n : null;
  }

  private toText(value: unknown): string | null {
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
  }
}
