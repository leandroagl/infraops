import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { isControlComplete, WindowsControlValue } from '../windows-control.util';

/** Updates y script de reinicio de un servidor o DC, o "No se pudo controlar" con motivo. */
@Component({
    selector: 'app-windows-control-fields',
    templateUrl: './windows-control-fields.component.html',
    styleUrl: './windows-control-fields.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class WindowsControlFieldsComponent {
  /** Controles: updates, restartScript, notChecked, notCheckedReason. */
  @Input() group!: FormGroup;
  /** Marca los campos si falta cargar algo (después de intentar completar). */
  @Input() showMissing = false;

  get notChecked(): boolean {
    return this.group.get('notChecked')?.value === true;
  }

  get missing(): boolean {
    return this.showMissing && !isControlComplete(this.group.getRawValue() as WindowsControlValue);
  }

  selectClass(value: string | null): string {
    if (value === 'ok') return 'mf-sel--ok';
    if (value === 'pending' || value === 'no_task') return 'mf-sel--warn';
    if (value === 'failed' || value === 'error') return 'mf-sel--crit';
    return 'mf-sel--na';
  }
}
