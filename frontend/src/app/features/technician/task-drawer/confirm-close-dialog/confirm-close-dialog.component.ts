import { Component, Inject, ChangeDetectionStrategy } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TaskType, TaskTypeConfigDto } from '../../../../core/models/task.models';
import { DocGapGroup } from '../../../../shared/utils/doc-gaps';
import { typeLabelLong } from '../../../../shared/utils/task-labels';

export interface ConfirmCloseDialogData {
  mode: 'DONE' | 'NOT_DONE';
  taskType: TaskType;
  config: TaskTypeConfigDto;
  odooTicketId: number | null;
  issuesSummary: {
    dcdiagErrors: string[];
    veeamMissing: boolean;
    emptyFields: string[];
  };
  /** Lo que queda sin documentar en InfraDoc (solo tipos con ficha). start = lo que faltaba al empezar. */
  docGaps?: { groups: DocGapGroup[]; total: number; start: number | null };
}

export interface ConfirmCloseDialogResult {
  confirmed: boolean;
  reason?: string;
  docGapReason?: string;
}

@Component({
    selector: 'app-confirm-close-dialog',
    templateUrl: './confirm-close-dialog.component.html',
    styleUrls: ['./confirm-close-dialog.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ConfirmCloseDialogComponent {
  readonly reasonCtrl = new FormControl('', [Validators.required]);
  readonly docReasonCtrl = new FormControl('');

  constructor(
    private dialogRef: MatDialogRef<ConfirmCloseDialogComponent, ConfirmCloseDialogResult | null>,
    @Inject(MAT_DIALOG_DATA) public data: ConfirmCloseDialogData,
  ) {}

  get formattedTime(): string {
    const m = this.data.config.defaultTimeMinutes ?? 0;
    const h = Math.floor(m / 60);
    const min = m % 60;
    return `${h}:${min.toString().padStart(2, '0')} h`;
  }

  get hasAlerts(): boolean {
    const { dcdiagErrors, veeamMissing } = this.data.issuesSummary;
    return dcdiagErrors.length > 0 || veeamMissing;
  }

  get hasDocGaps(): boolean {
    return this.data.mode === 'DONE' && (this.data.docGaps?.total ?? 0) > 0;
  }

  get docGapsTitle(): string {
    const total = this.data.docGaps?.total ?? 0;
    return total === 1
      ? 'Queda 1 dato sin documentar en InfraDoc'
      : `Quedan ${total} datos sin documentar en InfraDoc`;
  }

  /** Cuántos completó durante el control; 0 si no se sabe qué faltaba al empezar. */
  get docCompleted(): number {
    const { total = 0, start = null } = this.data.docGaps ?? {};
    return start === null ? 0 : Math.max(0, start - total);
  }

  get typeLabel(): string { return typeLabelLong(this.data.taskType); }

  /** ok = cierre limpio · warn = cierre con alertas o no realizada (efecto en Odoo). */
  get intent(): 'ok' | 'warn' {
    return this.data.mode === 'NOT_DONE' || this.hasAlerts || this.hasDocGaps ? 'warn' : 'ok';
  }

  get showTags(): boolean {
    return this.data.mode === 'DONE' && this.data.config.odooTagNames.length > 0;
  }

  get showTicket(): boolean {
    return this.data.mode === 'DONE' && this.data.odooTicketId != null;
  }

  get confirmLabel(): string {
    if (this.data.mode === 'NOT_DONE') return 'Confirmar — no realizado';
    if (this.hasDocGaps) return 'Cerrar igual';
    return this.hasAlerts ? 'Confirmar con alertas' : 'Confirmar cierre';
  }

  get cancelLabel(): string { return this.hasDocGaps ? 'Volver y completar' : 'Cancelar'; }

  confirm(): void {
    if (this.data.mode === 'NOT_DONE') {
      if (this.reasonCtrl.invalid) {
        this.reasonCtrl.markAsTouched();
        return;
      }
      this.dialogRef.close({ confirmed: true, reason: this.reasonCtrl.value! });
    } else {
      const docGapReason = this.hasDocGaps ? this.docReasonCtrl.value?.trim() : '';
      this.dialogRef.close({ confirmed: true, ...(docGapReason ? { docGapReason } : {}) });
    }
  }

  cancel(): void { this.dialogRef.close(null); }
}
