import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { Task, TaskGroup } from '../../../core/models/task.models';
import { Technician } from '../../../core/models/technician.models';
import { Client } from '../../../core/models/client.models';
import { typeLabel, typeBadge, statusLabel, statusBadge, expirationTypeLabel } from '../../../shared/utils/task-labels';
import { formatOdooTicketId } from '../../../shared/utils/odoo';
import { DeviationBadge } from '../../../shared/utils/deviation-badge';
import { ListPrefs, SortDir, sortByName } from '../../../shared/utils/list-prefs';

export const TASKS_PREFS_KEY = 'infraops.tasks';

@Component({
    selector: 'app-cycle-table',
    templateUrl: './cycle-table.component.html',
    styleUrl: './cycle-table.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class CycleTableComponent {
  @Input() groups: TaskGroup[] = [];
  @Input() selectedTaskId: string | null = null;
  @Input() taskTypes: { value: string; label: string }[] = [];
  @Input() technicians: Technician[] = [];
  @Input() taskStatuses: { value: string; label: string }[] = [];
  @Input() clients: Client[] = [];
  @Input() clientFilter: string | null = null;
  @Input() typeFilter: string | null = null;
  @Input() techFilter: string | null = null;
  @Input() statusFilter: string | null = null;
  @Input() deviationBadges: Record<string, DeviationBadge | null> = {};
  @Output() taskSelected = new EventEmitter<Task>();
  @Output() clientFilterChange = new EventEmitter<string | null>();
  @Output() typeFilterChange = new EventEmitter<string | null>();
  @Output() techFilterChange = new EventEmitter<string | null>();
  @Output() statusFilterChange = new EventEmitter<string | null>();

  /** Orden por cliente y clientes colapsados, recordados en localStorage (mismo patrón que las listas de Admin). */
  readonly prefs = new ListPrefs(TASKS_PREFS_KEY);
  private sortedCache: { groups: TaskGroup[]; sort: SortDir; value: TaskGroup[] } | null = null;

  get sortedGroups(): TaskGroup[] {
    const c = this.sortedCache;
    const sort = this.prefs.sortDir;
    if (c && c.groups === this.groups && c.sort === sort) return c.value;
    const value = sortByName(this.groups, g => g.clientName, sort);
    this.sortedCache = { groups: this.groups, sort, value };
    return value;
  }

  isOpen(group: TaskGroup): boolean {
    return !this.prefs.isCollapsed(group.clientId);
  }

  toggleGroup(group: TaskGroup): void {
    this.prefs.toggleCollapsed(group.clientId);
  }

  onSortChange(dir: SortDir): void {
    this.prefs.setSort(dir);
  }

  /** El padre reconstruye `groups` en cada change detection: sin trackBy las filas se recrean
   *  (y se destruye el tooltip de notas al hacer hover). */
  trackGroup(_: number, group: TaskGroup): string { return group.clientId; }
  trackTask(_: number, task: Task): string { return task.id; }

  get selectedTechnicianObj(): Technician | null {
    if (!this.techFilter) return null;
    return this.technicians?.find(t => t.id === this.techFilter) ?? null;
  }

  onClientFilterChange(value: string | null): void {
    this.clientFilterChange.emit(value);
  }

  onTypeFilterChange(value: string | null): void {
    this.typeFilterChange.emit(value);
  }

  onTechFilterChange(value: string | null): void {
    this.techFilterChange.emit(value);
  }

  /** Chip "doc incompleta": solo en tareas cerradas con faltantes de documentación. */
  showDocChip(task: Task): boolean {
    return (task.status === 'DONE' || task.status === 'ESCALATED') && (task.docGapCount ?? 0) > 0;
  }

  onStatusFilterChange(value: string | null): void {
    this.statusFilterChange.emit(value);
  }

  groupDoneCount(group: TaskGroup): number {
    return group.tasks.filter(t => t.status === 'DONE').length;
  }

  groupProgressPct(group: TaskGroup): number {
    if (!group.tasks.length) return 0;
    return Math.round((this.groupDoneCount(group) / group.tasks.length) * 100);
  }

  typeLabel(t: Task): string  {
    return t.type === 'EXPIRATION_CONTROL'
      ? expirationTypeLabel(t.expirationType)
      : typeLabel(t.type);
  }
  typeBadge(t: Task): string  { return typeBadge(t.type); }
  statusLabel(t: Task): string { return statusLabel(t.status); }
  statusBadge(t: Task): string { return statusBadge(t.status); }

  ticketLabel(t: Task): string {
    return t.odooTicketId != null ? formatOdooTicketId(t.odooTicketId) : '—';
  }

  deviationBadge(t: Task): DeviationBadge | null {
    return this.deviationBadges[t.id] ?? null;
  }

  deviationBadgeClass(t: Task): string {
    return this.deviationBadge(t)?.status === 'PENDING' ? 'badge--warn' : 'badge--accent';
  }

  deviationBadgeTooltip(t: Task): string {
    const badge = this.deviationBadge(t);
    if (!badge) return '';
    if (badge.status === 'PENDING') {
      return badge.count > 1 ? `${badge.count} desvíos pendientes de confirmación` : 'Desvío pendiente de confirmación';
    }
    return badge.ticketIds.length
      ? `Ticket${badge.ticketIds.length > 1 ? 's' : ''} ${badge.ticketIds.map(id => '#' + id).join(', ')}`
      : 'Desvío confirmado';
  }
}
