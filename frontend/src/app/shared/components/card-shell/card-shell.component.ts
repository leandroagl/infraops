import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';

/** ok/warn/crit = semántica de color · info = neutro · ha = par HA (violeta) · err = sin datos (gris). */
export type CardState = 'ok' | 'warn' | 'crit' | 'info' | 'ha' | 'err';

/**
 * Card común de los drawers (Monitoreo, fichas InfraDoc, banners de Mis Tareas): franja lateral y
 * título con el color del estado, badges, chip "doc incompleta · N" y botón de colapsar opcionales.
 *
 * Slots: `[badges]` (antes del chip), `[sub]` (subtítulo con formato, si `subtitle` es null),
 * el cuerpo por defecto (solo con `expanded`) y `[foot]` (banda de pie con fondo del estado,
 * visible siempre; si no se proyecta nada no se renderiza).
 */
@Component({
    selector: 'app-card-shell',
    templateUrl: './card-shell.component.html',
    styleUrl: './card-shell.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class CardShellComponent {
  @Input() title = '';
  @Input() subtitle: string | null = null;
  @Input() state: CardState = 'warn';
  /** null = no mostrar chip (cargando, error, o sin control). */
  @Input() gapCount: number | null = null;
  @Input() readOnlyBadge = false;
  @Input() expanded = false;
  @Input() collapsible = true;
  @Output() expandedChange = new EventEmitter<boolean>();

  toggle(): void {
    this.expanded = !this.expanded;
    this.expandedChange.emit(this.expanded);
  }
}
