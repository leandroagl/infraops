import { Component, DestroyRef, ElementRef, HostListener, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { of, Subject } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { ClientsService } from '../../../core/services/clients.service';
import {
  ClientActiveServices,
  ClientSubscriptionHours,
  ClientWithHoursAndServices,
  hoursZone,
  HoursZone,
} from '../../../core/models/client.models';
import { MonitoringItem } from '../../../core/models/monitoring.models';
import { Task } from '../../../core/models/task.models';
import { MonitoringState, MonitoringStore } from '../../../core/services/monitoring-store.service';
import { TasksService } from '../../../core/services/tasks.service';
import { compareItems, filterItems } from '../../monitoring/monitoring-view.utils';
import { buildAttention, ClientAttention } from './client-attention.util';
import { matchesSearch } from '../../../shared/utils/search';

const MONTH_NAMES = [
  'Enero','Febrero','Marzo','Abril','Mayo','Junio',
  'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre',
];

@Component({
    selector: 'app-clients-list',
    templateUrl: './clients-list.component.html',
    styleUrls: ['./clients-list.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ClientsListComponent implements OnInit {
  allClients: ClientWithHoursAndServices[] = [];
  selectedZone: HoursZone | null = null;
  serviceFilter: string | null = null;
  nameQuery = '';
  loadError = false;
  /** Odoo no respondió las horas del mes elegido (distinto de "sin abono"). */
  hoursError = false;

  /** Tareas del mes elegido, de todos los clientes; null = cargando o falló. */
  tasks: Task[] | null = null;
  tasksError = false;
  monitoringItems: MonitoringItem[] = [];
  /** Todas las fuentes de Monitoreo leídas: recién ahí "sin alertas" es cierto. */
  monitoringReady = false;
  monitoringFailed = false;
  /** Clientes con la lectura de Backups fallida: solo de ellos no se puede afirmar que estén al día. */
  private backupFailed = new Set<string>();

  /** Cliente abierto en el drawer. */
  selectedId: string | null = null;
  // Datos del drawer: se recalculan solo cuando cambian (referencias estables para sus @Input).
  selectedTasks: Task[] | null = null;
  selectedAlerts: MonitoringItem[] = [];
  period: { year: number; month: number };

  private readonly attentionCache = new Map<string, ClientAttention>();

  readonly zoneLabels: Record<HoursZone, string> = {
    crit: 'Sin actividad', low: 'Uso bajo', ok: 'Normal', warn: 'Excedente',
  };

  get loading(): boolean { return !this.hoursLoaded || !this.servicesLoaded; }
  selectedMonth: number;
  selectedYear:  number;
  sortCol: 'name' | 'hours' | 'status' = 'name';
  sortDir: 'asc' | 'desc' = 'asc';

  private readonly load$ = new Subject<void>();
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private hoursData: ClientSubscriptionHours[] = [];
  private hoursLoaded = false;
  private servicesData: ClientActiveServices[] = [];
  private servicesLoaded = false;

  constructor(
    private readonly clientsService: ClientsService,
    private readonly tasksService: TasksService,
    private readonly monitoringStore: MonitoringStore,
  ) {
    const now     = new Date();
    this.selectedMonth = now.getMonth() + 1;
    this.selectedYear  = now.getFullYear();
    this.period = { year: this.selectedYear, month: this.selectedMonth };
  }

  ngOnInit(): void {
    // Carga lista de clientes una sola vez
    this.clientsService.getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.allClients = this.mergeData(data.filter((c) => c.isActive));
        },
        error: () => { this.loadError = true; },
      });

    // Carga horas reactivamente al navegar entre meses
    this.load$
      .pipe(
        // El error se maneja adentro: si cortara el stream, cambiar de mes dejaría de pedir horas.
        switchMap(() =>
          this.clientsService.getSubscriptionHours(this.selectedMonth, this.selectedYear)
            .pipe(catchError(() => of(null)))
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((hoursData) => {
        this.hoursError = hoursData === null;
        this.hoursData = hoursData ?? [];
        this.hoursLoaded = true;
        this.allClients = this.mergeData(this.allClients);
        this.closeIfHidden();
      });

    this.load$
      .pipe(
        switchMap(() => this.tasksService.getAll({ year: this.selectedYear, month: this.selectedMonth })
          .pipe(catchError(() => of(null)))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((tasks) => {
        this.tasks = tasks;
        this.tasksError = tasks === null;
        this.attentionCache.clear();
        this.updateDrawerData();
      });

    this.monitoringStore.state$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((state) => this.applyMonitoring(state));
    this.monitoringStore.open();

    // Carga servicios activos una sola vez en paralelo
    this.clientsService.getActiveServices()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (servicesData) => {
          this.servicesData = servicesData;
          this.servicesLoaded = true;
          this.allClients = this.mergeData(this.allClients);
        },
        error: () => {
          this.servicesData = [];
          this.servicesLoaded = true;
          this.allClients = this.mergeData(this.allClients);
        },
      });

    this.load$.next();
  }

  // Combina la lista de clientes con horas y servicios ya recibidos, sin importar
  // el orden de llegada entre los tres requests paralelos.
  private mergeData(clients: ClientWithHoursAndServices[]): ClientWithHoursAndServices[] {
    const hoursMap = new Map(this.hoursData.map((h) => [h.clientId, h]));
    const servicesMap = new Map(this.servicesData.map((s) => [s.clientId, s]));
    return clients.map((c) => ({
      ...c,
      hours: this.hoursLoaded && !this.hoursError
        ? (hoursMap.get(c.id) ?? { clientId: c.id, contracted: 0, delivered: 0, available: 0 })
        : undefined,
      activeServices: this.servicesLoaded ? (servicesMap.get(c.id) ?? { clientId: c.id, services: [] }) : undefined,
    }));
  }

  private applyMonitoring(state: MonitoringState): void {
    this.monitoringItems = state.items;
    this.monitoringFailed = Object.keys(state.sourceErrors).length > 0 || state.prtgFailingSince !== null;
    this.backupFailed = new Set(state.backupFailedClientIds);
    this.monitoringReady = !this.monitoringFailed && !state.prtgPending && !Object.values(state.loading).some(Boolean);
    this.attentionCache.clear();
    this.updateDrawerData();
  }

  /** Críticos y tareas abiertas del cliente; se recalcula solo cuando cambian tareas o Monitoreo. */
  attention(clientId: string): ClientAttention {
    let value = this.attentionCache.get(clientId);
    if (!value) {
      value = buildAttention(
        clientId, this.tasks, this.monitoringItems, this.monitoringReady && !this.backupFailed.has(clientId),
      );
      this.attentionCache.set(clientId, value);
    }
    return value;
  }

  // ── Month navigation ────────────────────────────────────────
  get monthLabel(): string {
    return `${MONTH_NAMES[this.selectedMonth - 1]} ${this.selectedYear}`;
  }

  get isPastMonth(): boolean {
    const now = new Date();
    return this.selectedYear < now.getFullYear()
      || (this.selectedYear === now.getFullYear() && this.selectedMonth < now.getMonth() + 1);
  }

  get isCurrentMonth(): boolean {
    const now = new Date();
    return this.selectedMonth === now.getMonth() + 1 && this.selectedYear === now.getFullYear();
  }

  navigateMonth(dir: -1 | 1): void {
    if (dir === 1 && this.isCurrentMonth) return;  // no navegar al futuro

    let m = this.selectedMonth + dir;
    let y = this.selectedYear;
    if (m < 1)  { m = 12; y--; }
    if (m > 12) { m = 1;  y++; }

    // Marcar horas como cargando (skeleton) antes de pedir al servidor
    this.allClients = this.allClients.map((c) => ({ ...c, hours: undefined }));
    this.selectedMonth = m;
    this.selectedYear  = y;
    this.hoursError    = false;
    this.hoursLoaded   = false;
    this.tasks         = null;
    this.tasksError    = false;
    this.period        = { year: y, month: m };
    this.attentionCache.clear();
    this.updateDrawerData();
    this.load$.next();
  }

  // ── Filters ─────────────────────────────────────────────────
  get availableServices(): string[] {
    const names = new Set<string>();
    this.allClients.forEach(c =>
      c.activeServices?.services.forEach(s => names.add(s.name))
    );
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'es'));
  }

  onServiceFilterChange(value: string | null): void {
    this.serviceFilter = value;
    this.closeIfHidden();
  }

  onSearch(value: string): void {
    this.nameQuery = value;
    this.closeIfHidden();
  }

  get hasFilters(): boolean {
    return !!(this.selectedZone || this.serviceFilter || this.nameQuery.trim());
  }

  get filteredClients(): ClientWithHoursAndServices[] {
    const zone = this.selectedZone;
    const svc  = this.serviceFilter;
    const dir  = this.sortDir === 'asc' ? 1 : -1;

    return this.allClients
      .filter((c) => {
        const nameMatch = matchesSearch(this.nameQuery, c.name);
        // Sin horas todavía (cargando) o con Odoo caído, la zona no se puede evaluar: no oculta clientes.
        const zoneMatch = !zone || c.hours == null || (c.hours.contracted > 0
          && this.getHoursState(c.hours) === zone);
        const svcMatch  = !svc || (c.activeServices?.services.some(s => s.name === svc) ?? false);
        return nameMatch && zoneMatch && svcMatch;
      })
      .sort((a, b) => {
        switch (this.sortCol) {
          case 'name':
            return dir * a.name.localeCompare(b.name, 'es');
          case 'hours': {
            const getPct = (h: ClientSubscriptionHours | null | undefined) => {
              if (!h || !h.contracted) return -1;
              return h.delivered / h.contracted;
            };
            return dir * (getPct(a.hours) - getPct(b.hours));
          }
          case 'status': {
            const oA = a.hours?.contracted ? this.ZONE_ORDER[this.getHoursState(a.hours)] : -1;
            const oB = b.hours?.contracted ? this.ZONE_ORDER[this.getHoursState(b.hours)] : -1;
            return dir * (oA - oB);
          }
          default:
            return 0;
        }
      });
  }

  private readonly ZONE_ORDER: Record<HoursZone, number> = { crit: 0, low: 1, ok: 2, warn: 3 };

  setSort(col: 'name' | 'hours' | 'status'): void {
    if (this.sortCol === col) {
      this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortCol = col;
      this.sortDir = 'asc';
    }
  }

  toggleZone(zone: HoursZone): void {
    this.selectedZone = this.selectedZone === zone ? null : zone;
    this.closeIfHidden();
  }

  // ── Drawer ──────────────────────────────────────────────────
  get selectedClient(): ClientWithHoursAndServices | null {
    return this.allClients.find((c) => c.id === this.selectedId) ?? null;
  }

  get selectedZoneBadge(): HoursZone | null {
    const hours = this.selectedClient?.hours;
    return hours && hours.contracted > 0 ? this.getHoursState(hours) : null;
  }

  get selectedAlertsFailed(): boolean {
    return this.monitoringFailed || (this.selectedId !== null && this.backupFailed.has(this.selectedId));
  }

  toggleClient(id: string): void {
    this.selectClient(this.selectedId === id ? null : id);
  }

  closeDrawer(): void {
    this.selectClient(null);
  }

  /** ↑ ↓ cambian de cliente y Esc cierra, salvo que la tecla sea de otro control (campo, select, menú, diálogo). */
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (this.selectedId === null || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, [role="combobox"], [role="listbox"], [role="menu"], [role="dialog"]')) return;
    if (event.key === 'Escape') { this.closeDrawer(); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const visible = this.filteredClients;
    const index = visible.findIndex((c) => c.id === this.selectedId);
    const next = visible[index + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    this.selectClient(next.id);
    const row = this.host.nativeElement.querySelector<HTMLElement>(`[data-client="${next.id}"]`);
    row?.scrollIntoView({ block: 'nearest' });
    // El foco acompaña solo si estaba en una fila: así Enter actúa sobre el cliente que se ve.
    if (document.activeElement?.closest('.client-row')) row?.focus();
  }

  private selectClient(id: string | null): void {
    this.selectedId = id;
    this.updateDrawerData();
  }

  private updateDrawerData(): void {
    const id = this.selectedId;
    this.selectedTasks = this.tasks && id ? this.tasks.filter((t) => t.clientId === id) : null;
    this.selectedAlerts = !id ? [] : filterItems(this.monitoringItems, {
      mode: 'active', sources: ['BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG'], onlyNoTicket: false, severity: null, query: '', clientId: id,
    }).sort(compareItems);
  }

  /** El cliente abierto dejó de cumplir los filtros: el drawer no puede quedar sobre una fila que no se ve. */
  private closeIfHidden(): void {
    if (this.selectedId && !this.filteredClients.some((c) => c.id === this.selectedId)) this.closeDrawer();
  }

  // ── KPI helpers ─────────────────────────────────────────────
  get kpiHours(): { contracted: number; delivered: number; available: number } {
    return this.allClients
      .filter((c) => c.hours != null && c.hours.contracted > 0)
      .reduce(
        (acc, c) => ({
          contracted: acc.contracted + c.hours!.contracted,
          delivered:  acc.delivered  + c.hours!.delivered,
          available:  acc.available  + c.hours!.available,
        }),
        { contracted: 0, delivered: 0, available: 0 },
      );
  }

  get kpiHoursPct(): number {
    const { contracted, delivered } = this.kpiHours;
    if (contracted === 0) return 0;
    return Math.round((delivered / contracted) * 100);
  }

  get kpiStates(): { ok: number; warn: number; crit: number; low: number } {
    return this.allClients
      .filter((c) => c.hours != null && c.hours.contracted > 0)
      .reduce(
        (acc, c) => {
          const state = this.getHoursState(c.hours!);
          return { ...acc, [state]: acc[state] + 1 };
        },
        { ok: 0, warn: 0, crit: 0, low: 0 },
      );
  }

  zonePct(count: number): number {
    const { ok, warn, crit, low } = this.kpiStates;
    const total = ok + warn + crit + low;
    return total === 0 ? 0 : Math.round((count / total) * 100);
  }

  // ── Hour state methods ───────────────────────────────────────
  /** Zona de consumo: una sola regla para KPIs, badge, barra y %. */
  getHoursState(hours: ClientSubscriptionHours): HoursZone {
    return hoursZone(hours, { year: this.selectedYear, month: this.selectedMonth }, new Date());
  }

  getHoursPct(hours: ClientSubscriptionHours): number {
    if (hours.contracted === 0) return 0;
    return Math.round((hours.delivered / hours.contracted) * 100);
  }

  getHoursBarWidth(hours: ClientSubscriptionHours): number {
    return Math.min(100, this.getHoursPct(hours));
  }

  get globalHoursZone(): HoursZone {
    return hoursZone(this.kpiHours, { year: this.selectedYear, month: this.selectedMonth }, new Date());
  }
}
