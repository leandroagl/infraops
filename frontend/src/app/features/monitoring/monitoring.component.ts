import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, Subscription, interval, takeUntil } from 'rxjs';
import { MonitoringItem, MonitoringSeverity, MonitoringSource } from '../../core/models/monitoring.models';
import { AuthService } from '../../core/services/auth.service';
import { MonitoringState, MonitoringStore } from '../../core/services/monitoring-store.service';
import {
  ClientGroup, compareItems, computeKpis, filterItems, formatAge, groupByClient, sourceClass, MonitoringFilters, MonitoringKpis, MonitoringMode,
  sourceCounts,
} from './monitoring-view.utils';

const ALL_SOURCES: MonitoringSource[] = ['BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG'];
/** PRTG se relee cada minuto mientras Monitoreo está abierto (las demás fuentes, solo a mano o al entrar). */
const PRTG_POLL_MS = 60_000;

export type MonitoringView = 'client' | 'list' | 'cards';

export const SOURCE_LABEL: Record<MonitoringSource, string> = {
  BACKUP: 'Backups', NETWORK: 'Red', EXPIRATION: 'Vencimientos', PRTG: 'PRTG',
};

@Component({
    selector: 'app-monitoring',
    templateUrl: './monitoring.component.html',
    styleUrl: './monitoring.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MonitoringComponent implements OnInit, OnDestroy {
  readonly sources = ALL_SOURCES;
  readonly sourceLabel = SOURCE_LABEL;
  readonly sourceClass = sourceClass;
  /** Sufijo de color de cada fuente: mismos colores que los chips .src (bkp / net / exp). */
  readonly sourceChipKey: Record<MonitoringSource, string> = {
    BACKUP: 'bkp', NETWORK: 'net', EXPIRATION: 'exp', PRTG: 'prtg',
  };
  readonly modes: { key: MonitoringMode; label: string }[] = [
    { key: 'active', label: 'Activos' },
    { key: 'upcoming', label: 'Próximos' },
    { key: 'all', label: 'Todo' },
  ];

  items: MonitoringItem[] = [];
  sourceErrors: Partial<Record<MonitoringSource, string>> = {};
  loading: Record<MonitoringSource, boolean> = { BACKUP: false, NETWORK: false, EXPIRATION: false, PRTG: false };
  /** Avance de las lecturas en vivo de Backups (null fuera de la etapa 2). */
  backupProgress: { done: number; total: number } | null = null;
  /** Hora de lo guardado que se muestra mientras llegan las lecturas en vivo. */
  backupSavedAt: string | null = null;
  /** PRTG: desde cuándo no responde (banner CRIT); null si responde. */
  prtgFailingSince: string | null = null;
  prtgHasData = false;
  filters: MonitoringFilters = { mode: 'active', sources: [...ALL_SOURCES], onlyNoTicket: false, severity: null, query: '', clientId: null };
  view: MonitoringView = 'client';
  selectedId: string | null = null;

  // Derived state, recomputed on every change (see recompute)
  visible: MonitoringItem[] = [];
  sortedVisible: MonitoringItem[] = [];
  groups: ClientGroup[] = [];
  kpis: MonitoringKpis = computeKpis([], ALL_SOURCES);
  modeCounts: Record<MonitoringMode, number> = { active: 0, upcoming: 0, all: 0 };
  sourceTotals: Record<MonitoringSource, number> = { BACKUP: 0, NETWORK: 0, EXPIRATION: 0, PRTG: 0 };
  /** Otras señales del mismo cliente que el ítem seleccionado (ver updateRelated). */
  relatedItems: MonitoringItem[] = [];
  horizonCount = 0;
  clientCount = 0;

  private readonly groupOverrides = new Map<string, boolean>();
  private stateSub?: Subscription;
  private paramSub?: Subscription;
  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly store: MonitoringStore,
    private readonly auth: AuthService,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
  ) {}

  /** El estado vive en MonitoringStore: al volver se ve lo último al instante y se refresca atrás. */
  ngOnInit(): void {
    this.stateSub = this.store.state$.subscribe(state => this.applyState(state));
    this.paramSub = this.route.queryParamMap.subscribe(params => {
      this.applyClientParam(params.get('client'));
      this.applySourceParam(params.get('source'));
    });
    this.store.open();
    interval(PRTG_POLL_MS).pipe(takeUntil(this.destroy$)).subscribe(() => this.store.pollPrtg());
  }

  /**
   * `?source=EXPIRATION` (redirect de /notifications o la campana) filtra en esa fuente. Se escucha y no se lee
   * del snapshot: con /monitoreo ya abierto Angular reusa el componente y la campana solo cambia el query param.
   */
  private applySourceParam(param: string | null): void {
    const source = param as MonitoringSource | null;
    if (!source || !ALL_SOURCES.includes(source)) return;
    this.setSources([source]);
  }

  /** `?client=<id>` (drawer de Clientes) deja solo ese cliente; otro link sin el param lo quita. */
  private applyClientParam(clientId: string | null): void {
    if (clientId === this.filters.clientId) return;
    this.filters = { ...this.filters, clientId };
    this.recompute();
  }

  /** Solo se deja de escuchar: las lecturas en curso siguen y quedan en el store. */
  ngOnDestroy(): void {
    this.stateSub?.unsubscribe();
    this.paramSub?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  get isAdmin(): boolean { return this.auth.getCurrentUser()?.role === 'ADMIN'; }

  openConfig(): void {
    this.router.navigate(['/admin/monitoreo']);
  }

  get isLoading(): boolean {
    return ALL_SOURCES.some(s => this.loading[s]);
  }

  get failedSources(): MonitoringSource[] {
    return ALL_SOURCES.filter(s => this.sourceErrors[s] !== undefined);
  }

  get loadingLabel(): string {
    return ALL_SOURCES.filter(s => this.loading[s])
      .map(s => s === 'BACKUP' && this.backupProgress
        ? `${SOURCE_LABEL[s]} ${this.backupProgress.done}/${this.backupProgress.total}`
        : SOURCE_LABEL[s])
      .join(', ');
  }

  get oldestLabel(): string {
    return formatAge(this.kpis.oldest?.since ?? null);
  }

  groupCounts(group: ClientGroup): { cls: string; label: string; n: number }[] {
    const defs: { sev: MonitoringSeverity; cls: string; label: string }[] = [
      { sev: 'CRIT', cls: 'crit', label: 'crít' },
      { sev: 'WARN', cls: 'warn', label: 'adv' },
      { sev: 'UPCOMING', cls: 'info', label: 'próx' },
      { sev: 'OK', cls: 'ok', label: 'ok' },
    ];
    return defs
      .map(d => ({ cls: d.cls, label: d.label, n: group.items.filter(i => i.severity === d.sev).length }))
      .filter(c => c.n > 0);
  }

  groupMeta(group: ClientGroup): string {
    if (group.worst !== 'CRIT' && group.worst !== 'WARN') return '';
    return group.noTicketCount ? `${group.noTicketCount} sin ticket` : 'todos con ticket';
  }

  get showHorizonNote(): boolean {
    return this.horizonCount > 0 && this.filters.mode === 'active' && this.filters.sources.includes('EXPIRATION');
  }

  /** "Actualizar": cada fuente se pide y se pinta por separado; una lenta o caída no frena a las demás. */
  refresh(): void {
    this.store.refresh();
  }

  /** El drawer detectó datos viejos (409): se relee solo esa fuente. */
  onSourceStale(source: MonitoringSource): void {
    this.store.refreshSource(source);
  }

  setMode(mode: MonitoringMode): void {
    this.filters = { ...this.filters, mode, severity: mode === 'active' ? this.filters.severity : null };
    this.recompute();
  }

  setView(view: MonitoringView): void {
    this.view = view;
  }

  setSources(sources: MonitoringSource[]): void {
    this.filters = { ...this.filters, sources: ALL_SOURCES.filter(s => sources.includes(s)) };
    this.recompute();
  }

  setOnlyNoTicket(onlyNoTicket: boolean): void {
    this.filters = { ...this.filters, onlyNoTicket };
    this.recompute();
  }

  setQuery(query: string): void {
    this.filters = { ...this.filters, query };
    this.recompute();
  }

  toggleSeverityKpi(severity: 'CRIT' | 'WARN'): void {
    const same = this.filters.severity === severity && this.filters.mode === 'active';
    this.filters = { ...this.filters, mode: 'active', severity: same ? null : severity };
    this.recompute();
  }

  toggleNoTicketKpi(): void {
    this.setOnlyNoTicket(!this.filters.onlyNoTicket);
  }

  resetFilters(): void {
    this.filters = { ...this.filters, sources: [...ALL_SOURCES], onlyNoTicket: false, severity: null, query: '', clientId: null };
    this.recompute();
  }

  get hasExtraFilters(): boolean {
    const f = this.filters;
    return f.severity !== null || f.onlyNoTicket || f.query.trim() !== '' || f.clientId !== null || f.sources.length < ALL_SOURCES.length;
  }

  isGroupOpen(group: ClientGroup): boolean {
    return this.groupOverrides.get(group.key) ?? group.worst === 'CRIT';
  }

  setGroupOpen(group: ClientGroup, open: boolean): void {
    this.groupOverrides.set(group.key, open);
  }

  onItemSelected(item: MonitoringItem): void {
    this.selectedId = item.id;
    this.updateRelated();
  }

  /** Card: abre el drawer con la señal más grave del cliente (las demás quedan como relacionadas). */
  selectGroup(group: ClientGroup): void {
    this.onItemSelected(group.items[0]);
  }

  isGroupSelected(group: ClientGroup): boolean {
    return this.selectedId !== null && group.items.some(i => i.id === this.selectedId);
  }

  get selectedItem(): MonitoringItem | null {
    return this.items.find(i => i.id === this.selectedId) ?? null;
  }


  closeDrawer(): void {
    this.selectedId = null;
    this.updateRelated();
  }

  trackGroup(_: number, group: ClientGroup): string { return group.key; }
  trackItem(_: number, item: MonitoringItem): string { return item.id; }

  private applyState(state: MonitoringState): void {
    this.items = state.items;
    this.loading = state.loading;
    this.sourceErrors = state.sourceErrors;
    this.backupProgress = state.backupProgress;
    this.backupSavedAt = state.backupSavedAt;
    this.prtgFailingSince = state.prtgFailingSince;
    this.prtgHasData = state.prtgHasData;
    this.recompute();
  }

  private recompute(): void {
    const f = this.filters;
    this.visible = filterItems(this.items, f);
    this.sortedVisible = [...this.visible].sort(compareItems);
    this.groups = groupByClient(this.visible);
    this.clientCount = this.groups.length;
    this.kpis = computeKpis(this.items, f.sources);
    this.sourceTotals = sourceCounts(this.items, f.mode, f.query);
    for (const mode of this.modes) {
      this.modeCounts[mode.key] = filterItems(this.items, {
        mode: mode.key, sources: f.sources, onlyNoTicket: false, severity: null, query: '', clientId: f.clientId,
      }).length;
    }
    this.horizonCount = this.items.filter(i => i.source === 'EXPIRATION' && i.severity === 'UPCOMING').length;
    this.updateRelated();
  }

  /** Por id de cliente, o por nombre si no hay match en InfraOps. */
  private updateRelated(): void {
    const sel = this.selectedItem;
    this.relatedItems = !sel ? [] : this.items
      .filter(i => i.id !== sel.id && (sel.clientId ? i.clientId === sel.clientId : i.clientId === null && i.clientName === sel.clientName))
      .sort(compareItems);
  }
}

