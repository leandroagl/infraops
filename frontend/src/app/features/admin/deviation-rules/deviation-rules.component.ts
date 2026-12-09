import { Component, OnInit } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, forkJoin, of } from 'rxjs';
import { DeviationRulesService } from '../../../core/services/deviation-rules.service';
import { ClientsService } from '../../../core/services/clients.service';
import { HelpdeskTagDto, IntegrationConfigService } from '../../../core/services/integration-config.service';
import {
  DeviationCatalogGroup,
  DeviationCatalogSignal,
} from '../../../core/models/deviation-rule.models';
import { Client } from '../../../core/models/client.models';
import { TaskType } from '../../../core/models/task.models';
import { typeLabel } from '../../../shared/utils/task-labels';
import { SignalRuleView, SignalRulesApi } from '../signal-rules/signal-rules.models';
import { deviationRulesApi } from './deviation-rules-api';

const TYPE_COLORS: Partial<Record<TaskType, string>> = {
  QNAP_MAINTENANCE: 'var(--nas)',
  WINDOWS_DOMAIN_MAINTENANCE: 'var(--win)',
  VEEAM_BACKUP: 'var(--bkp)',
  UPS_CONTROL: 'var(--ups)',
  AV_CONTROL: 'var(--av)',
};

@Component({
  selector: 'app-deviation-rules',
  templateUrl: './deviation-rules.component.html',
  styleUrl: './deviation-rules.component.scss',
})
export class DeviationRulesComponent implements OnInit {
  readonly textVariables = ['{cliente}', '{tipo}', '{señal}', '{valor}', '{umbral}'];

  groups: DeviationCatalogGroup[] = [];
  tags: HelpdeskTagDto[] = [];
  clients: Client[] = [];
  apis = new Map<TaskType, SignalRulesApi>();
  supportTeamName: string | null = null;
  loading = true;
  saved = false;

  constructor(
    private rulesSvc: DeviationRulesService,
    private integrationSvc: IntegrationConfigService,
    private clientsSvc: ClientsService,
    private snackBar: MatSnackBar,
  ) {}

  ngOnInit(): void {
    forkJoin({
      catalog: this.rulesSvc.getCatalog(),
      odoo: this.integrationSvc.getOdoo().pipe(catchError(() => of(null))),
      teams: this.integrationSvc.getHelpdeskTeams().pipe(catchError(() => of([]))),
      tags: this.integrationSvc.getHelpdeskTags().pipe(catchError(() => of([]))),
      clients: this.clientsSvc.getAll().pipe(catchError(() => of([] as Client[]))),
    }).subscribe({
      next: ({ catalog, odoo, teams, tags, clients }) => {
        this.groups = catalog;
        this.apis = new Map(catalog.map(g => [g.taskType, deviationRulesApi(this.rulesSvc, g.taskType)]));
        this.tags = tags;
        this.clients = [...clients].sort((a, b) => a.name.localeCompare(b.name));
        const teamId = odoo?.supportHelpdeskTeamId ?? null;
        this.supportTeamName = teamId ? (teams.find(t => t.id === teamId)?.name ?? `#${teamId}`) : null;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.showError('No se pudo cargar el catálogo de reglas.');
      },
    });
  }

  trackGroup = (_: number, g: DeviationCatalogGroup): string => g.taskType;
  trackSignal = (_: number, s: DeviationCatalogSignal): string => s.key;

  typeLabel(type: TaskType): string {
    return typeLabel(type);
  }

  typeColor(type: TaskType): string {
    return TYPE_COLORS[type] ?? 'var(--accent)';
  }

  activeCount(group: DeviationCatalogGroup): number {
    return group.signals.filter(s => s.enabled).length;
  }

  saveTags(group: DeviationCatalogGroup, tagIds: number[]): void {
    const previous = group.tagIds;
    this.replaceGroup(group.taskType, { tagIds });
    this.rulesSvc.updateTypeTags(group.taskType, tagIds).subscribe({
      next: res => { this.replaceGroup(group.taskType, { tagIds: res.tagIds }); this.saved = true; },
      error: err => {
        this.replaceGroup(group.taskType, { tagIds: previous });
        this.showError(err?.error?.message ?? 'No se pudieron guardar los tags.');
      },
    });
  }

  onSignalChange(group: DeviationCatalogGroup, updated: SignalRuleView): void {
    const current = group.signals.find(s => s.key === updated.key);
    this.replaceSignal(group.taskType, { ...current, ...updated } as DeviationCatalogSignal);
    this.saved = true;
  }

  /** Reemplazo inmutable de una señal dentro de su grupo. */
  replaceSignal(taskType: TaskType, updated: DeviationCatalogSignal): void {
    this.groups = this.groups.map(g =>
      g.taskType !== taskType ? g : { ...g, signals: g.signals.map(s => (s.key === updated.key ? updated : s)) },
    );
  }

  private replaceGroup(taskType: TaskType, patch: Partial<DeviationCatalogGroup>): void {
    this.groups = this.groups.map(g => (g.taskType === taskType ? { ...g, ...patch } : g));
  }

  private showError(message: string): void {
    this.snackBar.open(message, '', { duration: 3000, panelClass: 'snack-error' });
  }
}
