import { Component, Inject } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SignalRuleView, SignalRulesApi } from '../signal-rules.models';

export interface SignalTextsDialogData {
  signal: SignalRuleView;
  groupLabel: string;
  api: SignalRulesApi;
  /** Variables que acepta el texto del ticket de esta fuente (se muestran en el hint). */
  variables: string[];
}

/** Título y descripción del ticket de una señal; vacío = texto predeterminado. */
@Component({
  selector: 'app-signal-texts-dialog',
  templateUrl: './signal-texts-dialog.component.html',
  styleUrl: './signal-texts-dialog.component.scss',
})
export class SignalTextsDialogComponent {
  saving = false;

  form = new FormGroup({
    ticketTitle: new FormControl<string>('', { nonNullable: true }),
    ticketDescription: new FormControl<string>('', { nonNullable: true }),
  });

  constructor(
    private dialogRef: MatDialogRef<SignalTextsDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: SignalTextsDialogData,
    private snackBar: MatSnackBar,
  ) {
    this.form.setValue({
      ticketTitle: data.signal.ticketTitle ?? '',
      ticketDescription: data.signal.ticketDescription ?? '',
    });
  }

  get signalText(): string {
    const s = this.data.signal;
    return s.phrase ? `${s.phrase.before} ${s.thresholdNumber ?? ''} ${s.phrase.after}` : s.label;
  }

  save(): void {
    const v = this.form.getRawValue();
    this.persist(v.ticketTitle.trim() || null, v.ticketDescription.trim() ? v.ticketDescription : null);
  }

  restoreDefaults(): void {
    this.persist(null, null);
  }

  cancel(): void {
    this.dialogRef.close(undefined);
  }

  private persist(ticketTitle: string | null, ticketDescription: string | null): void {
    this.saving = true;
    this.data.api
      .upsertRule(this.data.signal.key, { ticketTitle, ticketDescription })
      .subscribe({
        next: updated => this.dialogRef.close(updated),
        error: err => {
          this.saving = false;
          this.snackBar.open(err?.error?.message ?? 'No se pudieron guardar los textos.', '', {
            duration: 3000,
            panelClass: 'snack-error',
          });
        },
      });
  }
}
