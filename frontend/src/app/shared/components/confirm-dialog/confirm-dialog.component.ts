import { Component, Inject, ChangeDetectionStrategy } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';

export interface ConfirmDialogData {
  title: string;
  message: string;
  subtitle?: string;
  /** Texto del botón de confirmación. Default "Eliminar". */
  confirmLabel?: string;
  /** Default crit (borrar). warn = acción con efecto pero no destructiva. */
  intent?: 'crit' | 'warn';
}

@Component({
    selector: 'app-confirm-dialog',
    templateUrl: './confirm-dialog.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ConfirmDialogComponent {
  constructor(@Inject(MAT_DIALOG_DATA) public data: ConfirmDialogData) {}

  get intent(): 'crit' | 'warn' { return this.data.intent ?? 'crit'; }
  get confirmLabel(): string { return this.data.confirmLabel ?? 'Eliminar'; }
  get subtitle(): string | null {
    return this.data.subtitle ?? (this.intent === 'crit' ? 'No se puede deshacer' : null);
  }
}
