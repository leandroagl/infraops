import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import {
  CreateDeviationOverridePayload,
  DeviationOverrideView,
} from '../../../../core/models/deviation-rule.models';
import { Client } from '../../../../core/models/client.models';
import { SignalRuleView, SignalRulesApi } from '../signal-rules.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';

/** Excepciones por cliente de una señal: otro umbral o "no aplicar". */
@Component({
    selector: 'app-signal-overrides-panel',
    templateUrl: './signal-overrides-panel.component.html',
    styleUrl: './signal-overrides-panel.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SignalOverridesPanelComponent {
  @Input() signal!: SignalRuleView;
  @Input() api!: SignalRulesApi;
  @Input() clients: Client[] = [];
  @Output() overridesChange = new EventEmitter<DeviationOverrideView[]>();

  newClientId: string | null = null;
  newThreshold: number | null = null;
  newSkip = false;
  adding = false;

  constructor(private toast: ToastService) {}

  get isNumber(): boolean {
    return this.signal.valueType === 'number';
  }

  get availableClients(): Client[] {
    const used = new Set(this.signal.overrides.map(o => o.clientId));
    return this.clients.filter(c => c.isActive && !used.has(c.id));
  }

  /** Una excepción tiene que cambiar algo: "no aplicar", u otro umbral en señales numéricas. Las booleanas solo admiten "no aplicar". */
  get canAdd(): boolean {
    if (!this.newClientId || this.adding) return false;
    return !this.isNumber || this.newSkip || this.newThreshold !== null;
  }

  add(): void {
    if (!this.canAdd || !this.newClientId) return;
    const skip = !this.isNumber || this.newSkip;
    const payload: CreateDeviationOverridePayload = { clientId: this.newClientId, enabled: !skip };
    if (!skip && this.newThreshold !== null) payload.thresholdNumber = this.newThreshold;

    this.adding = true;
    this.api.createOverride(this.signal.key, payload).subscribe({
      next: created => {
        this.adding = false;
        this.overridesChange.emit([...this.signal.overrides, created]);
        this.newClientId = null;
        this.newThreshold = null;
        this.newSkip = false;
      },
      error: err => {
        this.adding = false;
        this.showError(err?.error?.message ?? 'No se pudo agregar la excepción.');
      },
    });
  }

  onThresholdChange(ov: DeviationOverrideView, input: { value: string }): void {
    const raw = input.value.trim();
    const value = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(value)) {
      input.value = String(ov.thresholdNumber ?? '');
      return;
    }
    if (value === ov.thresholdNumber) return;
    this.update(ov, { thresholdNumber: value }, () => { input.value = String(ov.thresholdNumber ?? ''); });
  }

  setSkip(ov: DeviationOverrideView, skip: boolean, source?: { checked: boolean }): void {
    this.update(ov, { enabled: !skip }, () => { if (source) source.checked = !skip; });
  }

  remove(ov: DeviationOverrideView): void {
    this.api.removeOverride(ov.id).subscribe({
      next: () => this.overridesChange.emit(this.signal.overrides.filter(o => o.id !== ov.id)),
      error: err => this.showError(err?.error?.message ?? 'No se pudo quitar la excepción.'),
    });
  }

  private update(
    ov: DeviationOverrideView,
    payload: { enabled?: boolean; thresholdNumber?: number | null },
    onError?: () => void,
  ): void {
    this.api.updateOverride(ov.id, payload).subscribe({
      next: updated => this.overridesChange.emit(this.signal.overrides.map(o => (o.id === ov.id ? updated : o))),
      error: err => {
        onError?.();
        this.showError(err?.error?.message ?? 'No se pudo guardar la excepción.');
      },
    });
  }

  private showError(message: string): void {
    this.toast.error(message);
  }
}
