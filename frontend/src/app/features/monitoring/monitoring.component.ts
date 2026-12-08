import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { MonitoringItem, MonitoringSeverity, MonitoringSource, MonitoringSourceResult } from '../../core/models/monitoring.models';
import { AuthService } from '../../core/services/auth.service';
import { MonitoringService } from '../../core/services/monitoring.service';
import {
  ClientGroup, compareItems, computeKpis, filterItems, formatAge, groupByClient, sourceClass, MonitoringFilters, MonitoringKpis, MonitoringMode,
  sourceCounts,
} from './monitoring-view.utils';

type ServiceSource = 'backup' | 'network' | 'expiration';

const ALL_SOURCES: MonitoringSource[] = ['BACKUP', 'NETWORK', 'EXPIRATION'];
const SERVICE_SOURCE: Record<MonitoringSource, ServiceSource> = {
  BACKUP: 'backup', NETWORK: 'network', EXPIRATION: 'expiration',
};

export const SOURCE_LABEL: Record<MonitoringSource, string> = {
  BACKUP: 'Backups', NETWORK: 'Red', EXPIRATION: 'Vencimientos',
};

@Component({
  selector: 'app-monitoring',
  templateUrl: './monitoring.component.html',
  styleUrl: './monitoring.component.scss',
})
export class MonitoringComponent implements OnInit, OnDestroy {
  readonly sources = ALL_SOURCES;
  readonly sourceLabel = SOURCE_LABEL;
  readonly sourceClass = sourceClass;
  readonly modes: { key: MonitoringMode; label: string }[] = [
    { key: 'active', label: 'Activos' },
    { key: 'upcoming', label: 'Próximos' },
    { key: 'all', label: 'Todo' },
  ];

  items: MonitoringItem[] = [];
  sourceErrors: Partial<Record<MonitoringSource, string>> = {};
  loading: Record<MonitoringSource, boolean> = { BACKUP: false, NETWORK: false, EXPIRATION: false };
  filters: MonitoringFilters = { mode: 'active', sources: [...ALL_SOURCES], onlyNoTicket: false, severity: null, query: '' };
  view: 'client' | 'list' = 'client';
  configOpen = false;
  selectedId: string | null = null;

  // Derived state, recomputed on every change (see recompute)
  visible: MonitoringItem[] = [];
  sortedVisible: MonitoringItem[] = [];
  groups: ClientGroup[] = [];
  kpis: MonitoringKpis = computeKpis([], ALL_SOURCES);
  modeCounts: Record<MonitoringMode, number> = { active: 0, upcoming: 0, all: 0 };
  sourceTotals: Record<MonitoringSource, number> = { BACKUP: 0, NETWORK: 0, EXPIRATION: 0 };
  /** Otras señales del mismo cliente que el ítem seleccionado (ver updateRelated). */
  relatedItems: MonitoringItem[] = [];
  horizonCount = 0;
  clientCount = 0;

  private readonly groupOverrides = new Map<string, boolean>();
  private readonly subscriptions = new Map<MonitoringSource, Subscription>();

  constructor(
    private readonly monitoring: MonitoringService,
    private readonly auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.refresh();
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach(sub => sub.unsubscribe());
  }

  get isAdmin(): boolean { return this.auth.getCurrentUser()?.role === 'ADMIN'; }

  toggleConfig(): void {
    this.configOpen = !this.configOpen;
    if (this.configOpen) {
      this.selectedId = null;
      this.updateRelated();
    }
  }

  get isLoading(): boolean {
    return ALL_SOURCES.some(s => this.loading[s]);
  }

  get failedSources(): MonitoringSource[] {
    return ALL_SOURCES.filter(s => this.sourceErrors[s] !== undefined);
  }

  get loadingLabel(): string {
    return ALL_SOURCES.filter(s => this.loading[s]).map(s => SOURCE_LABEL[s]).join(', ');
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

  /** Cada fuente se pide y se pinta por separado: una lenta o caída no frena a las demás. */
  refresh(): void {
    for (const source of ALL_SOURCES) this.refreshSource(source);
  }

  /** El drawer detectó datos viejos (409): se relee solo esa fuente. */
  onSourceStale(source: MonitoringSource): void {
    this.refreshSource(source);
  }

  private refreshSource(source: MonitoringSource): void {
    this.loading = { ...this.loading, [source]: true };
    // Una sola request viva por fuente: una respuesta lenta anterior no pisa a la nueva.
    this.subscriptions.get(source)?.unsubscribe();
    this.subscriptions.set(source, this.monitoring.getSource(SERVICE_SOURCE[source]).subscribe({
      next: result => this.applyResult(source, result),
      error: () => this.applyFailure(source, 'No se pudo leer la fuente'),
    }));
  }

  setMode(mode: MonitoringMode): void {
    this.filters = { ...this.filters, mode, severity: mode === 'active' ? this.filters.severity : null };
    this.recompute();
  }

  setView(view: 'client' | 'list'): void {
    this.view = view;
  }

  toggleSource(source: MonitoringSource): void {
    const sources = this.filters.sources.includes(source)
      ? this.filters.sources.filter(s => s !== source)
      : [...this.filters.sources, source];
    this.filters = { ...this.filters, sources };
    this.recompute();
  }

  onSourceChange(source: MonitoringSource, isUserInput: boolean): void {
    if (isUserInput) this.toggleSource(source);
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
    this.filters = { ...this.filters, sources: [...ALL_SOURCES], onlyNoTicket: false, severity: null, query: '' };
    this.recompute();
  }

  get hasExtraFilters(): boolean {
    const f = this.filters;
    return f.severity !== null || f.onlyNoTicket || f.query.trim() !== '' || f.sources.length < ALL_SOURCES.length;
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

  get selectedItem(): MonitoringItem | null {
    return this.items.find(i => i.id === this.selectedId) ?? null;
  }


  onTicketCreated(event: { itemId: string; odooTicketId: number }): void {
    const idx = this.items.findIndex(i => i.id === event.itemId);
    if (idx === -1) return;
    this.items[idx] = { ...this.items[idx], odooTicketId: event.odooTicketId };
    this.items = [...this.items];
    this.recompute();
  }

  closeDrawer(): void {
    this.selectedId = null;
    this.updateRelated();
  }

  trackGroup(_: number, group: ClientGroup): string { return group.key; }
  trackItem(_: number, item: MonitoringItem): string { return item.id; }

  private applyResult(source: MonitoringSource, result: MonitoringSourceResult): void {
    this.loading = { ...this.loading, [source]: false };
    if (!result.ok) {
      this.applyFailure(source, result.error ?? 'Sin lectura');
      return;
    }
    const { [source]: _removed, ...rest } = this.sourceErrors;
    this.sourceErrors = rest;
    this.setSourceItems(source, result.items);
  }

  private applyFailure(source: MonitoringSource, error: string): void {
    this.loading = { ...this.loading, [source]: false };
    this.sourceErrors = { ...this.sourceErrors, [source]: error };
    this.setSourceItems(source, []);
  }

  private setSourceItems(source: MonitoringSource, items: MonitoringItem[]): void {
    this.items = [...this.items.filter(i => i.source !== source), ...items];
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
        mode: mode.key, sources: f.sources, onlyNoTicket: false, severity: null, query: '',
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
