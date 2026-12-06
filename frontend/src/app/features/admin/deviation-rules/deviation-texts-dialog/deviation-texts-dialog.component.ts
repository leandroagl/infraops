import { Component, Inject } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DeviationRulesService } from '../../../../core/services/deviation-rules.service';
import { DeviationCatalogSignal } from '../../../../core/models/deviation-rule.models';
import { TaskType } from '../../../../core/models/task.models';

export interface DeviationTextsDialogData {
  taskType: TaskType;
  signal: DeviationCatalogSignal;
  groupLabel: string;
}

/** Título y descripción del ticket de una señal; vacío = texto predeterminado. */
@Component({
  selector: 'app-deviation-texts-dialog',
  templateUrl: './deviation-texts-dialog.component.html',
  styleUrl: './deviation-texts-dialog.component.scss',
})
export class DeviationTextsDialogComponent {
  saving = false;

  form = new FormGroup({
    ticketTitle: new FormControl<string>('', { nonNullable: true }),
    ticketDescription: new FormControl<string>('', { nonNullable: true }),
  });

  constructor(
    private dialogRef: MatDialogRef<DeviationTextsDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: DeviationTextsDialogData,
    private rulesSvc: DeviationRulesService,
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
    this.rulesSvc
      .upsertRule(this.data.taskType, this.data.signal.key, { ticketTitle, ticketDescription })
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
