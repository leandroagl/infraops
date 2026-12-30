import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { DeviationOverrideView } from '../../../../core/models/deviation-rule.models';
import { Client } from '../../../../core/models/client.models';
import { SignalRulePatch, SignalRuleView, SignalRulesApi } from '../signal-rules.models';
import {
  SignalTextsDialogComponent,
  SignalTextsDialogData,
} from '../signal-texts-dialog/signal-texts-dialog.component';
import { ToastService } from '../../../../shared/components/toast/toast.service';

/** Fila de una señal: toggle, umbral, excepciones por cliente y textos del ticket. Guarda vía `api`. */
@Component({
    selector: 'app-signal-rule-row',
    templateUrl: './signal-rule-row.component.html',
    styleUrl: './signal-rule-row.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SignalRuleRowComponent {
  @Input() signal!: SignalRuleView;
  @Input() clients: Client[] = [];
  @Input() api!: SignalRulesApi;
  @Input() groupLabel = '';
  /** Variables de plantilla que acepta el ticket de esta fuente (las muestra el diálogo de textos). */
  @Input() textVariables: string[] = [];
  @Input() showAutoTicket = false;
  /** false = señal global sin excepciones por cliente (PRTG). */
  @Input() showOverrides = true;
  @Output() signalChange = new EventEmitter<SignalRuleView>();

  overridesExpanded = false;

  constructor(private dialog: MatDialog, private toast: ToastService) {}

  get hasCustomText(): boolean {
    return !!(this.signal.ticketTitle || this.signal.ticketDescription);
  }

  toggleEnabled(enabled: boolean): void {
    this.save({ enabled }, { enabled });
  }

  toggleAutoTicket(autoTicket: boolean): void {
    this.save({ autoTicket }, { autoTicket });
  }

  onThresholdChange(input: { value: string }): void {
    const raw = input.value.trim();
    const value = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(value)) {
      input.value = String(this.signal.thresholdNumber ?? '');
      return;
    }
    if (value === this.signal.thresholdNumber) return;
    const original = this.signal;
    this.save({ thresholdNumber: value }, undefined, () => { input.value = String(original.thresholdNumber ?? ''); });
  }

  toggleOverrides(): void {
    this.overridesExpanded = !this.overridesExpanded;
  }

  onOverridesChange(overrides: DeviationOverrideView[]): void {
    this.signal = { ...this.signal, overrides };
    this.signalChange.emit(this.signal);
  }

  openTexts(): void {
    const data: SignalTextsDialogData = {
      signal: this.signal, groupLabel: this.groupLabel, api: this.api, variables: this.textVariables,
    };
    this.dialog
      .open(SignalTextsDialogComponent, { data, panelClass: 'dlg-lg', maxWidth: '92vw' })
      .afterClosed()
      .subscribe((updated: SignalRuleView | undefined) => {
        if (!updated) return;
        this.signal = updated;
        this.signalChange.emit(updated);
      });
  }

  /** `optimistic` se aplica ya en pantalla; ante error se vuelve a la señal original. */
  private save(payload: SignalRulePatch, optimistic?: Partial<SignalRuleView>, onError?: () => void): void {
    const original = this.signal;
    if (optimistic) this.signal = { ...original, ...optimistic };
    this.api.upsertRule(original.key, payload).subscribe({
      next: updated => {
        this.signal = updated;
        this.signalChange.emit(updated);
      },
      error: err => {
        this.signal = original;
        onError?.();
        this.toast.error(err?.error?.message ?? 'No se pudo guardar la regla.');
      },
    });
  }
}
