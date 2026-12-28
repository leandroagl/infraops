import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { Task, TaskGroup, TaskType, TaskStatus, CycleStats } from '../../core/models/task.models';
import { TasksService, TaskFilters } from '../../core/services/tasks.service';
import { AuthService } from '../../core/services/auth.service';
import { ClientsService } from '../../core/services/clients.service';
import { TechniciansService } from '../../core/services/technicians.service';
import { Client } from '../../core/models/client.models';
import { Technician } from '../../core/models/technician.models';
import { UserRole } from '../../core/models/auth.models';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TaskCreateDialogComponent } from './task-create-dialog/task-create-dialog.component';
import { environment } from '../../../environments/environment';
import { MaintenanceDeviationsService } from '../../core/services/maintenance-deviations.service';
import { MaintenanceDeviationDto } from '../../core/models/maintenance-deviation.models';
import { DeviationBadge, computeDeviationBadge } from '../../shared/utils/deviation-badge';
import { ToastService } from '../../shared/components/toast/toast.service';

/** Filtros de /tasks recordados en localStorage (mismo criterio que el orden y los clientes colapsados). */
export const TASKS_FILTERS_KEY = 'infraops.tasks.filters';

interface StoredTaskFilters {
  techFilter: string | null;
  clientFilter: string | null;
  typeFilter: TaskType | null;
  statusFilter: TaskStatus | null;
  docIncompleteFilter: boolean;
  unassignedFilter: boolean;
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

@Component({
    selector: 'app-tasks-unified',
    templateUrl: './tasks-unified.component.html',
    styleUrl: './tasks-unified.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TasksUnifiedComponent implements OnInit {
  tasks: Task[] = [];
  clients: Client[] = [];
  technicians: Technician[] = [];
  selectedTask: Task | null = null;
  loading = false;
  error = '';
  currentMonth: number;
  currentYear: number;
  techFilter: string | null = null;
  clientFilter: string | null = null;
  typeFilter: TaskType | null = null;
  statusFilter: TaskStatus | null = null;
  docIncompleteFilter = false;
  unassignedFilter = false;
  deviationBadges: Record<string, DeviationBadge | null> = {};

  readonly taskTypes: { value: TaskType; label: string }[] = [
    { value: 'SERVER_HOST_MAINTENANCE',  label: 'Servidores' },
    { value: 'WINDOWS_DOMAIN_MAINTENANCE', label: 'Dominio Windows' },
    { value: 'QNAP_MAINTENANCE',         label: 'QNAP' },
    { value: 'VEEAM_BACKUP',             label: 'Veeam Backup' },
    { value: 'ROUTER_MAINTENANCE',       label: 'Routers' },
    { value: 'TERMINAL_MAINTENANCE',     label: 'Terminales' },
    { value: 'SITE_VISIT',               label: 'Visita presencial' },
    { value: 'AV_CONTROL',               label: 'Antivirus' },
    { value: 'UPS_CONTROL',              label: 'UPS' },
    { value: 'ENDPOINT_INVENTORY',       label: 'Inventario endpoints' },
  ];

  readonly taskStatuses: { value: TaskStatus; label: string }[] = [
    { value: 'PENDING',     label: 'Pendiente' },
    { value: 'IN_PROGRESS', label: 'En progreso' },
    { value: 'DONE',        label: 'Hecho' },
    { value: 'ESCALATED',   label: 'Escalado' },
    { value: 'NOT_DONE',    label: 'No realizado' },
  ];

  /** Opciones del filtro de Estado de la tabla: los estados + "Doc incompleta" (doc_gap_count > 0). */
  readonly cycleStatusOptions: { value: string; label: string }[] = [
    ...this.taskStatuses,
    { value: 'DOC_INCOMPLETE', label: 'Doc incompleta' },
  ];

  get cycleStatusFilter(): string | null {
    return this.docIncompleteFilter ? 'DOC_INCOMPLETE' : this.statusFilter;
  }

  private readonly destroyRef = inject(DestroyRef);
  private readonly load$ = new Subject<void>();

  /** Se llegó desde el drawer de Clientes: esta visita no toca los filtros guardados. */
  private fromClientLink = false;

  constructor(
    private tasksService: TasksService,
    private clientsService: ClientsService,
    private techniciansService: TechniciansService,
    private authService: AuthService,
    private dialog: MatDialog,
    private toast: ToastService,
    private router: Router,
    private route: ActivatedRoute,
    private maintenanceDeviationsService: MaintenanceDeviationsService,
  ) {
    const now = new Date();
    this.currentMonth = now.getMonth() + 1;
    this.currentYear  = now.getFullYear();
  }

  get currentUser() { return this.authService.getCurrentUser(); }
  get userRole(): UserRole { return this.currentUser?.role ?? 'TECHNICIAN'; }

  get isAdmin(): boolean { return this.userRole === 'ADMIN'; }

  get canCreateTask(): boolean {
    return environment.allowManualTaskCreation && this.userRole === 'ADMIN';
  }

  /** ADMIN/TL generan el ciclo del mes desde acá (Admin es solo ADMIN). */
  get canGenerateCycle(): boolean {
    return this.userRole === 'ADMIN' || this.userRole === 'TL';
  }

  /** El backend creó las tareas del mes: hay que traerlas (no son un cambio conocido localmente). */
  onCycleGenerated(): void {
    this.load();
  }

  openTasksConfig(): void {
    this.router.navigate(['/admin/mantenimientos'], { queryParams: { tab: 'tipos' } });
  }

  get hasActiveFilters(): boolean {
    return !!(this.clientFilter || this.typeFilter || this.statusFilter || this.techFilter || this.unassignedFilter
      || this.docIncompleteFilter);
  }

  /** Ciclo cerrado si el mes/año seleccionado es anterior al actual */
  get cycleClosed(): boolean {
    const now = new Date();
    const nowYear  = now.getFullYear();
    const nowMonth = now.getMonth() + 1;
    return this.currentYear < nowYear
      || (this.currentYear === nowYear && this.currentMonth < nowMonth);
  }

  /** Etiqueta legible del mes/año seleccionado */
  get monthLabel(): string {
    const names = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                   'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
    return `${names[this.currentMonth - 1]} ${this.currentYear}`;
  }

  /** Tareas agrupadas por cliente, preservando el orden de inserción */
  get groups(): TaskGroup[] {
    const map = new Map<string, TaskGroup>();
    for (const task of this.tasks) {
      const clientId   = task.clientId;
      const clientName = task.client?.name ?? clientId;
      if (!map.has(clientId)) {
        map.set(clientId, { clientId, clientName, tasks: [] });
      }
      map.get(clientId)!.tasks.push(task);
    }
    return Array.from(map.values());
  }

  get isCurrentMonth(): boolean {
    const now = new Date();
    return this.currentYear === now.getFullYear() && this.currentMonth === (now.getMonth() + 1);
  }

  /** KPIs del ciclo actual — EXPIRATION_CONTROL no es cíclica, no cuenta para el ciclo mensual */
  get stats(): CycleStats {
    const cyclical = this.tasks.filter(t => t.type !== 'EXPIRATION_CONTROL');
    return {
      assigned:   cyclical.length,
      inprogress: cyclical.filter(t => t.status === 'IN_PROGRESS').length,
      pending:    cyclical.filter(t => t.status === 'PENDING').length,
      done:       cyclical.filter(t => t.status === 'DONE').length,
      escalated:  cyclical.filter(t => t.status === 'ESCALATED' || t.status === 'NOT_DONE').length,
      unassigned: this.tasks.filter(t => t.technicianId === null).length,
    };
  }

  ngOnInit(): void {
    if (!this.applyQueryParams()) this.restoreFilters();

    this.clientsService.getAll().pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(clients => { this.clients = clients; });

    this.techniciansService.getAll().pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(techs => { this.technicians = techs; });

    this.load$.pipe(
      switchMap(() => {
        this.loading = true;
        this.error   = '';
        const filters: TaskFilters = {
          month: this.currentMonth,
          year:  this.currentYear,
        };
        if (this.unassignedFilter) { filters.unassigned = true; }
        else if (this.techFilter)  { filters.technicianId = this.techFilter; }
        if (this.clientFilter) filters.clientId = this.clientFilter;
        if (this.typeFilter)   filters.type     = this.typeFilter;
        if (this.statusFilter) filters.status   = this.statusFilter;
        if (this.docIncompleteFilter) filters.docIncomplete = true;
        return this.tasksService.getAll(filters);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next:  tasks => { this.tasks = tasks; this.loading = false; this.loadDeviationBadges(tasks); },
      error: ()    => { this.error = 'No se pudieron cargar las tareas.'; this.loading = false; },
    });

    this.load$.next();
  }

  /** Dispara una recarga del ciclo seleccionado con los filtros activos */
  load(): void {
    this.persistFilters();
    this.load$.next();
  }

  /**
   * Link del drawer de Clientes (`?client=&year=&month=`): abre solo con ese cliente y mes, sin los filtros
   * guardados. En esa visita no se guarda nada: los filtros habituales quedan como estaban.
   */
  private applyQueryParams(): boolean {
    const params = this.route.snapshot.queryParamMap;
    const client = params.get('client');
    if (!client) return false;
    this.fromClientLink = true;
    this.clientFilter = client;
    const year = Number(params.get('year'));
    const month = Number(params.get('month'));
    if (Number.isInteger(year) && year >= 2020 && Number.isInteger(month) && month >= 1 && month <= 12) {
      this.currentYear = year;
      this.currentMonth = month;
    }
    return true;
  }

  private persistFilters(): void {
    if (this.fromClientLink) return;
    const value: StoredTaskFilters = {
      techFilter: this.techFilter,
      clientFilter: this.clientFilter,
      typeFilter: this.typeFilter,
      statusFilter: this.statusFilter,
      docIncompleteFilter: this.docIncompleteFilter,
      unassignedFilter: this.unassignedFilter,
    };
    localStorage.setItem(TASKS_FILTERS_KEY, JSON.stringify(value));
  }

  private restoreFilters(): void {
    let stored: Partial<Record<keyof StoredTaskFilters, unknown>> | null = null;
    try {
      stored = JSON.parse(localStorage.getItem(TASKS_FILTERS_KEY) ?? 'null');
    } catch {
      return;
    }
    if (!stored || typeof stored !== 'object') return;
    this.techFilter   = str(stored.techFilter);
    this.clientFilter = str(stored.clientFilter);
    const type = str(stored.typeFilter);
    this.typeFilter   = this.taskTypes.some(t => t.value === type) ? type as TaskType : null;
    const status = str(stored.statusFilter);
    this.statusFilter = this.taskStatuses.some(t => t.value === status) ? status as TaskStatus : null;
    this.docIncompleteFilter = stored.docIncompleteFilter === true;
    this.unassignedFilter    = stored.unassignedFilter === true;
    if (this.unassignedFilter) this.techFilter = null;
  }

  onTaskDeviationsChanged(deviations: MaintenanceDeviationDto[]): void {
    if (!this.selectedTask) return;
    this.deviationBadges = { ...this.deviationBadges, [this.selectedTask.id]: computeDeviationBadge(deviations) };
  }

  private loadDeviationBadges(tasks: Task[]): void {
    if (tasks.length === 0) { this.deviationBadges = {}; return; }
    this.maintenanceDeviationsService.getByTaskIds(tasks.map(t => t.id)).subscribe({
      next: deviations => {
        const byTask = new Map<string, MaintenanceDeviationDto[]>();
        for (const d of deviations) {
          byTask.set(d.taskId, [...(byTask.get(d.taskId) ?? []), d]);
        }
        const badges: Record<string, DeviationBadge | null> = {};
        for (const task of tasks) {
          badges[task.id] = computeDeviationBadge(byTask.get(task.id) ?? []);
        }
        this.deviationBadges = badges;
      },
      error: () => { this.deviationBadges = {}; },
    });
  }

  /** Navega al mes anterior y recarga */
  prevMonth(): void {
    if (this.currentMonth === 1) { this.currentMonth = 12; this.currentYear--; }
    else { this.currentMonth--; }
    this.selectedTask = null;
    this.load();
  }

  /** Navega al mes siguiente y recarga */
  nextMonth(): void {
    if (this.currentMonth === 12) { this.currentMonth = 1; this.currentYear++; }
    else { this.currentMonth++; }
    this.selectedTask = null;
    this.load();
  }

  onStatusFilterChange(status: string | null): void {
    this.docIncompleteFilter = status === 'DOC_INCOMPLETE';
    this.statusFilter = this.docIncompleteFilter ? null : status as TaskStatus | null;
    this.selectedTask = null;
    this.load();
  }

  onFilterChange(): void {
    this.selectedTask = null;
    this.load();
  }

  onClientFilterChange(value: string | null): void {
    this.clientFilter = value;
    this.onFilterChange();
  }

  onTypeFilterChange(value: string | null): void {
    this.typeFilter = value as TaskType | null;
    this.onFilterChange();
  }

  onTechFilterChange(value: string | null): void {
    this.techFilter = value;
    this.unassignedFilter = false;
    this.onFilterChange();
  }

  onUnassignedFilterChange(val: boolean): void {
    this.unassignedFilter = val;
    if (val) this.techFilter = null;
    this.onFilterChange();
  }

  clearFilters(): void {
    this.clientFilter    = null;
    this.typeFilter      = null;
    this.statusFilter    = null;
    this.docIncompleteFilter = false;
    this.techFilter      = null;
    this.unassignedFilter = false;
    this.selectedTask    = null;
    this.load();
  }

  selectTask(task: Task): void { this.selectedTask = task; }
  closeDrawer(): void          { this.selectedTask = null; }

  /** Actualiza el estado de la tarea seleccionada en el array local (sin recargar) */
  onTaskStatusChanged(status: TaskStatus): void {
    if (!this.selectedTask) return;
    const idx = this.tasks.findIndex(t => t.id === this.selectedTask!.id);
    if (idx !== -1) this.tasks[idx] = { ...this.tasks[idx], status };
  }

  onTaskCompleted(): void {
    this.onTaskStatusChanged('DONE');
    this.closeDrawer();
  }

  /** Actualiza el técnico asignado de la tarea seleccionada en el array local (sin recargar) */
  onTechnicianAssigned(updated: Task): void {
    const idx = this.tasks.findIndex(t => t.id === updated.id);
    if (idx !== -1) this.tasks[idx] = { ...this.tasks[idx], technicianId: updated.technicianId, technician: updated.technician };
  }

  onTaskNotDone(): void {
    this.onTaskStatusChanged('NOT_DONE');
    this.closeDrawer();
  }

  openCreateDialog(): void {
    const ref = this.dialog.open(TaskCreateDialogComponent, {
      panelClass: 'dlg-sm', maxWidth: '92vw',
      disableClose: true,
    });
    ref.afterClosed().pipe(
      takeUntilDestroyed(this.destroyRef),
      switchMap((created: Task | undefined) => created ? this.tasksService.getAll({
        month: this.currentMonth,
        year:  this.currentYear,
      }) : EMPTY),
    ).subscribe({
      next: tasks => { this.tasks = tasks; },
      error: () => this.toast.error('No se pudo recargar las tareas'),
    });
  }

}
