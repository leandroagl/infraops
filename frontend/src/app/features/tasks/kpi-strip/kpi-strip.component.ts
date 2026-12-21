import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { CycleStats } from '../../../core/models/task.models';
import { daysUntilCycleClose, urgencyLabel } from '../../../shared/utils/urgency';

@Component({
    selector: 'app-kpi-strip',
    templateUrl: './kpi-strip.component.html',
    styleUrl: './kpi-strip.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class KpiStripComponent {
  @Input() stats!: CycleStats;
  @Input() closed = false;
  @Input() activeStatusFilter: string | null = null;
  @Input() activeUnassignedFilter = false;
  @Output() statusFilterChange = new EventEmitter<string | null>();
  @Output() unassignedFilterChange = new EventEmitter<boolean>();

  toggleStatusFilter(status: string): void {
    this.statusFilterChange.emit(this.activeStatusFilter === status ? null : status);
  }

  get progressPct(): number {
    if (!this.stats?.assigned) return 0;
    return Math.round((this.stats.done / this.stats.assigned) * 100);
  }

  zonePct(val: number): number {
    if (!this.stats?.assigned) return 0;
    return Math.round((val / this.stats.assigned) * 100);
  }

  /** Mismo indicador de cierre de ciclo que se muestra en cada chip de tarea activa. */
  get closeLabel(): string {
    return urgencyLabel(daysUntilCycleClose());
  }
}
