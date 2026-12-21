import { Component, HostBinding, Input, ChangeDetectionStrategy } from '@angular/core';

/**
 * Color del popup según su intención: accent = crear/editar (default) · ok = confirmación positiva ·
 * warn = acción con efecto externo (Odoo) · crit = borrar · resto = color de un tipo de tarea/dispositivo.
 */
export type DialogIntent = 'accent' | 'ok' | 'warn' | 'crit'
  | 'vmware' | 'win' | 'nas' | 'bkp' | 'net' | 'purple' | 'av' | 'ups' | 'neutral';

/**
 * Formato único de popups (MatDialog): header tintado con el color de `intent`, ícono, título, subtítulo
 * y ✕; cuerpo con scroll propio; pie con nota opcional y acciones. Mockup: docs/mockups/dialogs-v1.html.
 *
 * Slots: `[icon]` (SVG inline), cuerpo por defecto, `[foot-note]` (texto a la izquierda del pie),
 * `[actions]` (botones; el primario lleva la clase `dlg-primary`).
 * Tamaño: lo define el caller con `panelClass: 'dlg-sm' | 'dlg-md' | 'dlg-lg'`.
 */
@Component({
    selector: 'app-dialog-shell',
    templateUrl: './dialog-shell.component.html',
    styleUrl: './dialog-shell.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class DialogShellComponent {
  @Input() title = '';
  @Input() subtitle: string | null = null;
  @Input() intent: DialogIntent = 'accent';
  /** false = sin ✕ (ej. contraseña que se muestra una sola vez). */
  @Input() closable = true;

  @HostBinding('class') get hostClass(): string {
    return `dlg-intent--${this.intent}`;
  }
}
