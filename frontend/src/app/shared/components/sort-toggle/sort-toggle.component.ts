import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { SortDir } from '../../utils/list-prefs';

/** Botón "Nombre A→Z / Z→A" de las listas agrupadas (Admin, /tasks). El estado lo guarda `ListPrefs`. */
@Component({
    selector: 'app-sort-toggle',
    templateUrl: './sort-toggle.component.html',
    styleUrl: './sort-toggle.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SortToggleComponent {
  @Input() sort: SortDir = 'asc';
  @Input() label = 'Nombre';
  /** Solo ícono + "A→Z", para headers de tabla. */
  @Input() compact = false;
  @Output() sortChange = new EventEmitter<SortDir>();

  toggle(): void {
    this.sortChange.emit(this.sort === 'asc' ? 'desc' : 'asc');
  }
}
