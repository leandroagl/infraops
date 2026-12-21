import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { forkJoin } from 'rxjs';
import { SchedulesService } from '../../../core/services/schedules.service';
import { ClientSchedule, MonthlyPreview, RotationConfig, ScheduleGroup } from '../../../core/models/schedule.models';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { matchesSearch } from '../../../shared/utils/search';
import { ListPrefs, SortDir, sortByName } from '../../../shared/utils/list-prefs';
import { RotationModalComponent } from './rotation-modal/rotation-modal.component';
import { expandCollapse, listHost, listItem } from '../../../shared/animations/motion';

export const PLANNING_PREFS_KEY = 'infraops.admin.planning';

type GroupKey = 'NONE' | 'BIMONTHLY_EVEN' | 'BIMONTHLY_ODD';

export interface PlanningGroup {
  key: GroupKey;
  title: string;
  months: string;
  rows: ClientSchedule[];
}

export interface PlanningMonth {
  month: number;
  name: string;
  group: 'BIMONTHLY_ODD' | 'BIMONTHLY_EVEN';
  preview: MonthlyPreview | null;
  isCurrent: boolean;
  isFuture: boolean;
}

interface TechOption { id: string; name: string; avatarUrl: string | null }
interface PlanningSummary { total: number; groupA: number; groupB: number; noGroup: number; noTechnician: number }
interface MonthMark { letter: string; active: boolean }

const MONTH_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const GROUP_META: Record<GroupKey, { title: string; months: string }> = {
  NONE:           { title: 'Sin grupo',             months: 'no generan tareas' },
  BIMONTHLY_EVEN: { title: 'Grupo A · meses pares',   months: 'Feb Abr Jun Ago Oct Dic' },
  BIMONTHLY_ODD:  { title: 'Grupo B · meses impares', months: 'Ene Mar May Jul Sep Nov' },
};
const marks = (active: (month: number) => boolean): readonly MonthMark[] =>
  MONTH_SHORT.map((m, i) => ({ letter: m[0], active: active(i + 1) }));
const MARKS_EVEN = marks(m => m % 2 === 0);
const MARKS_ODD  = marks(m => m % 2 === 1);
const MARKS_NONE = marks(() => false);

/**
 * Admin → Mantenimientos → Planificación: grupo bimestral y técnico de cada cliente,
 * historial del año (tira de 12 meses), ciclo del mes (app-cycle-generation) y rotación.
 */
@Component({
    selector: 'app-maintenance-planning',
    templateUrl: './maintenance-planning.component.html',
    styleUrl: './maintenance-planning.component.scss',
    animations: [expandCollapse, listHost, listItem],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MaintenancePlanningComponent implements OnInit {
  rows: ClientSchedule[] = [];
  technicians: TechOption[] = [];
  rotation: RotationConfig | null = null;
  months: PlanningMonth[] = [];
  year = new Date().getFullYear();
  loading = false;
  loadError = false;
  loadingMonths = false;
  saved = false;
  search = '';
  technicianFilter: string | null = null;
  /** Orden por nombre y cards colapsadas, recordados en localStorage. */
  readonly prefs = new ListPrefs(PLANNING_PREFS_KEY);

  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly schedulesService: SchedulesService,
    private readonly dialog: MatDialog,
    private readonly toast: ToastService,
  ) {}

  ngOnInit(): void {
    this.load();
    this.loadMonths();
    this.schedulesService.getRotationConfig()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: cfg => { this.rotation = cfg; } });
  }

  // ── asignaciones ──────────────────────────────────────────────

  load(): void {
    this.loading = true;
    this.loadError = false;
    forkJoin({
      schedules: this.schedulesService.findAll(),
      clients: this.schedulesService.getClients(),
      technicians: this.schedulesService.getTechnicians(),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ schedules, clients, technicians }) => {
        const byClient = new Map(schedules.map(s => [s.clientId, s]));
        this.rows = clients
          .filter(c => c.isActive)
          .map(c => byClient.get(c.id) ?? {
            id: '', clientId: c.id, client: { id: c.id, name: c.name },
            scheduleGroup: null, technicianId: null, technician: null, isActive: true,
          });
        this.technicians = technicians.map(t => ({ id: t.id, name: t.user?.name ?? t.id, avatarUrl: t.user?.avatarUrl ?? null }));
        this.loading = false;
      },
      error: () => { this.loading = false; this.loadError = true; },
    });
  }

  // groups/summary memoizados: una referencia nueva en cada change detection recrea todas las filas del
  // *ngFor (mat-select, toggles, avatares) y dispara otro ciclo → loop que cuelga el navegador.
  private groupsCache: {
    rows: ClientSchedule[]; search: string; tech: string | null; sort: SortDir; value: PlanningGroup[];
  } | null = null;
  private summaryCache: { rows: ClientSchedule[]; value: PlanningSummary } | null = null;

  get groups(): PlanningGroup[] {
    const c = this.groupsCache;
    const sort = this.prefs.sortDir;
    if (c && c.rows === this.rows && c.search === this.search && c.tech === this.technicianFilter && c.sort === sort) {
      return c.value;
    }
    const visible = sortByName(
      this.rows.filter(r =>
        matchesSearch(this.search, r.client.name)
        && (!this.technicianFilter || r.technicianId === this.technicianFilter)),
      r => r.client.name,
      sort,
    );
    const value = (['NONE', 'BIMONTHLY_EVEN', 'BIMONTHLY_ODD'] as GroupKey[])
      .map(key => ({
        key,
        ...GROUP_META[key],
        rows: visible.filter(r => (r.scheduleGroup ?? 'NONE') === key),
      }))
      .filter(g => g.key !== 'NONE' || g.rows.length > 0);
    this.groupsCache = { rows: this.rows, search: this.search, tech: this.technicianFilter, sort, value };
    return value;
  }

  /** Con búsqueda o filtro de técnico activo todas las cards se muestran abiertas, para ver los resultados. */
  isOpen(g: PlanningGroup): boolean {
    return !!this.search.trim() || !!this.technicianFilter || !this.prefs.isCollapsed(g.key);
  }

  toggleGroup(g: PlanningGroup): void {
    this.prefs.toggleCollapsed(g.key);
  }

  onSortChange(dir: SortDir): void {
    this.prefs.setSort(dir);
  }

  get summary(): PlanningSummary {
    if (this.summaryCache?.rows === this.rows) return this.summaryCache.value;
    const value = {
      total: this.rows.length,
      groupA: this.rows.filter(r => r.scheduleGroup === 'BIMONTHLY_EVEN').length,
      groupB: this.rows.filter(r => r.scheduleGroup === 'BIMONTHLY_ODD').length,
      noGroup: this.rows.filter(r => !r.scheduleGroup).length,
      noTechnician: this.rows.filter(r => r.scheduleGroup && !r.technicianId).length,
    };
    this.summaryCache = { rows: this.rows, value };
    return value;
  }

  trackGroup = (_: number, g: PlanningGroup): GroupKey => g.key;

  monthMarks(group: ScheduleGroup): readonly MonthMark[] {
    return group === 'BIMONTHLY_EVEN' ? MARKS_EVEN : group === 'BIMONTHLY_ODD' ? MARKS_ODD : MARKS_NONE;
  }

  techFor(id: string | null): TechOption | null {
    return id ? this.technicians.find(t => t.id === id) ?? null : null;
  }

  onGroupChange(row: ClientSchedule, scheduleGroup: ScheduleGroup): void {
    this.save(row, { scheduleGroup, technicianId: row.technicianId });
  }

  onTechnicianChange(row: ClientSchedule, technicianId: string | null): void {
    this.save(row, { scheduleGroup: row.scheduleGroup, technicianId });
  }

  /** Guardado optimista: actualiza la fila ya, revierte si el backend falla. */
  private save(row: ClientSchedule, body: { scheduleGroup: ScheduleGroup; technicianId: string | null }): void {
    const previous = row;
    this.replaceRow({ ...row, ...body });
    this.saved = false;
    this.schedulesService.upsert(row.clientId, body).subscribe({
      next: updated => { this.replaceRow(updated); this.saved = true; },
      error: (err: { error?: { message?: string } }) => {
        this.replaceRow(previous);
        this.toast.error(err?.error?.message ?? 'No se pudo guardar la planificación');
      },
    });
  }

  private replaceRow(row: ClientSchedule): void {
    const idx = this.rows.findIndex(r => r.clientId === row.clientId);
    if (idx !== -1) this.rows = this.rows.map((r, i) => (i === idx ? row : r));
  }

  trackRow = (_: number, r: ClientSchedule): string => r.clientId;

  // ── tira de 12 meses ──────────────────────────────────────────

  prevYear(): void { this.year--; this.loadMonths(); }
  nextYear(): void { this.year++; this.loadMonths(); }

  get isCurrentYear(): boolean { return this.year === new Date().getFullYear(); }

  private loadMonths(): void {
    const now = new Date();
    const cy = now.getFullYear(), cm = now.getMonth() + 1;
    this.loadingMonths = true;
    forkJoin(Array.from({ length: 12 }, (_, i) => this.schedulesService.getMonthlyPreview(this.year, i + 1)))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: previews => {
          this.months = previews.map((p, i) => ({
            month: i + 1,
            name: MONTH_SHORT[i],
            group: p.group,
            preview: p,
            isCurrent: this.year === cy && i + 1 === cm,
            isFuture: this.year > cy || (this.year === cy && i + 1 > cm),
          }));
          this.loadingMonths = false;
        },
        error: () => { this.loadingMonths = false; },
      });
  }

  /** Tras generar el ciclo: refresca solo la card del mes en curso (los números los calcula el backend). */
  onGenerated(): void {
    const idx = this.months.findIndex(m => m.isCurrent);
    if (idx === -1) return;
    this.schedulesService.getMonthlyPreview(this.year, idx + 1)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: p => { this.months = this.months.map((m, i) => (i === idx ? { ...m, preview: p } : m)); } });
  }

  // ── rotación ──────────────────────────────────────────────────

  openRotation(): void {
    this.dialog.open(RotationModalComponent, { panelClass: 'dlg-md', maxWidth: '92vw', data: this.rotation })
      .afterClosed()
      .subscribe((cfg: RotationConfig | undefined) => { if (cfg) this.rotation = cfg; });
  }
}
