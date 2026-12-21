import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';

/**
 * Esqueleto visual común de los drawers de detalle (Mis Tareas, Monitoreo):
 * header (ícono + cliente + cerrar, fila meta, extra), body scrolleable y footer de acciones.
 * Slots: [drawer-icon], [drawer-meta], [drawer-header], body (default), [drawer-footer].
 * Para que meta/footer queden como ítems flex directos, proyectar con
 * `<ng-container ngProjectAs="[drawer-meta]">`.
 */
@Component({
    selector: 'app-drawer-shell',
    templateUrl: './drawer-shell.component.html',
    styleUrl: './drawer-shell.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class DrawerShellComponent {
  @Input({ required: true }) title!: string;
  @Input() iconStyle: Record<string, string> = {};
  @Output() closed = new EventEmitter<void>();
}
