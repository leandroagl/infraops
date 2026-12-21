import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { ClientsService } from '../../../core/services/clients.service';
import { AuthService } from '../../../core/services/auth.service';
import {
  ClientActiveServices,
  ClientSubscriptionHours,
  ClientWithHoursAndServices,
  hoursBarState,
  HoursBarState,
} from '../../../core/models/client.models';

export type HoursZone = 'crit' | 'low' | 'ok' | 'warn';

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
  nameFilter: string | null = null;
  loadError = false;

  get loading(): boolean { return !this.hoursLoaded || !this.servicesLoaded; }
  selectedMonth: number;
  selectedYear:  number;
  sortCol: 'name' | 'hours' | 'status' = 'name';
  sortDir: 'asc' | 'desc' = 'asc';

  private readonly load$ = new Subject<void>();
  private readonly destroyRef = inject(DestroyRef);
  private hoursData: ClientSubscriptionHours[] = [];
  private hoursLoaded = false;
  private servicesData: ClientActiveServices[] = [];
  private servicesLoaded = false;

  constructor(
    private readonly clientsService: ClientsService,
    private readonly authService: AuthService,
    private readonly router: Router,
  ) {
    const now     = new Date();
    this.selectedMonth = now.getMonth() + 1;
    this.selectedYear  = now.getFullYear();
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
        switchMap(() =>
          this.clientsService.getSubscriptionHours(this.selectedMonth, this.selectedYear)
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (hoursData) => {
          this.hoursData = hoursData;
          this.hoursLoaded = true;
          this.allClients = this.mergeData(this.allClients);
        },
        error: () => {
          this.hoursData = [];
          this.hoursLoaded = true;
          this.allClients = this.mergeData(this.allClients);
        },
      });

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
      hours: this.hoursLoaded
        ? (hoursMap.get(c.id) ?? { clientId: c.id, contracted: 0, delivered: 0, available: 0 })
        : undefined,
      activeServices: this.servicesLoaded ? (servicesMap.get(c.id) ?? { clientId: c.id, services: [] }) : undefined,
    }));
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
    this.selectedZone  = null;
    this.serviceFilter = null;
    this.nameFilter    = null;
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
  }

  setNameFilter(id: string | null): void {
    this.nameFilter = id;
  }

  get filteredClients(): ClientWithHoursAndServices[] {
    const zone = this.selectedZone;
    const svc  = this.serviceFilter;
    const name = this.nameFilter;
    const dir  = this.sortDir === 'asc' ? 1 : -1;

    return this.allClients
      .filter((c) => {
        const nameMatch = !name || c.id === name;
        const zoneMatch = !zone || (c.hours != null && c.hours.contracted > 0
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
  }

  navigateToClient(id: string): void {
    this.router.navigate(['/clients', id]);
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
  /** Zona de consumo — para filtros del KPI strip (sin cambios). */
  getHoursState(hours: ClientSubscriptionHours): HoursZone {
    if (hours.contracted === 0) return 'ok';
    const pct = hours.delivered / hours.contracted;
    if (pct > 1)    return 'warn';
    if (pct >= 0.6) return 'ok';
    if (pct > 0)    return 'low';
    return 'crit';
  }

  /** Calidad de consumo — para color de barras (mayor consumo = mejor). */
  getHoursBarState(hours: ClientSubscriptionHours): HoursBarState {
    if (hours.contracted === 0) return 'crit';
    const pct = Math.round((hours.delivered / hours.contracted) * 100);
    return hoursBarState(pct);
  }

  getHoursPct(hours: ClientSubscriptionHours): number {
    if (hours.contracted === 0) return 0;
    return Math.round((hours.delivered / hours.contracted) * 100);
  }

  getHoursBarWidth(hours: ClientSubscriptionHours): number {
    return Math.min(100, this.getHoursPct(hours));
  }

  get globalHoursBarState(): HoursBarState {
    return hoursBarState(this.kpiHoursPct);
  }
}
