import { Component, EventEmitter, Input, Output } from '@angular/core';

export type DocCardState = 'ok' | 'warn' | 'err' | 'ha';

/**
 * Cáscara común de las fichas InfraDoc (servidores, routers, redes): dot de estado, título,
 * badges, chip "doc incompleta · N" y botón de colapsar. El contenido se proyecta.
 *
 * Slots: `[badges]` (antes del chip), `[sub]` (subtítulo con formato, si `subtitle` es null)
 * y el cuerpo por defecto (solo se muestra con `expanded`).
 */
@Component({
  selector: 'app-doc-card-shell',
  templateUrl: './doc-card-shell.component.html',
  styleUrl: './doc-card-shell.component.scss',
})
export class DocCardShellComponent {
  @Input() title = '';
  @Input() subtitle: string | null = null;
  @Input() state: DocCardState = 'warn';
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
