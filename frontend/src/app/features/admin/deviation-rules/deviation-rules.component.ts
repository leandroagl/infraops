import { Component, OnInit } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, forkJoin, of } from 'rxjs';
import { DeviationRulesService } from '../../../core/services/deviation-rules.service';
import { HelpdeskTagDto, IntegrationConfigService } from '../../../core/services/integration-config.service';
import {
  DeviationCatalogGroup,
  DeviationCatalogSignal,
  UpsertDeviationRulePayload,
} from '../../../core/models/deviation-rule.models';
import { TaskType } from '../../../core/models/task.models';
import { typeLabel } from '../../../shared/utils/task-labels';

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
  groups: DeviationCatalogGroup[] = [];
  tags: HelpdeskTagDto[] = [];
  supportTeamName: string | null = null;
  loading = true;
  saved = false;

  constructor(
    private rulesSvc: DeviationRulesService,
    private integrationSvc: IntegrationConfigService,
    private snackBar: MatSnackBar,
  ) {}

  ngOnInit(): void {
    forkJoin({
      catalog: this.rulesSvc.getCatalog(),
      odoo: this.integrationSvc.getOdoo().pipe(catchError(() => of(null))),
      teams: this.integrationSvc.getHelpdeskTeams().pipe(catchError(() => of([]))),
      tags: this.integrationSvc.getHelpdeskTags().pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ catalog, odoo, teams, tags }) => {
        this.groups = catalog;
        this.tags = tags;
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

  hasCustomText(s: DeviationCatalogSignal): boolean {
    return !!(s.ticketTitle || s.ticketDescription);
  }

  toggleSignal(group: DeviationCatalogGroup, s: DeviationCatalogSignal, enabled: boolean): void {
    this.replaceSignal(group.taskType, { ...s, enabled });
    this.save(group, s, { enabled });
  }

  onThresholdChange(group: DeviationCatalogGroup, s: DeviationCatalogSignal, input: { value: string }): void {
    const raw = input.value.trim();
    const value = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(value)) {
      input.value = String(s.thresholdNumber ?? '');
      return;
    }
    if (value === s.thresholdNumber) return;
    this.save(group, s, { thresholdNumber: value }, () => { input.value = String(s.thresholdNumber ?? ''); });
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

  /** Reemplazo inmutable de una señal dentro de su grupo. */
  replaceSignal(taskType: TaskType, updated: DeviationCatalogSignal): void {
    this.groups = this.groups.map(g =>
      g.taskType !== taskType ? g : { ...g, signals: g.signals.map(s => (s.key === updated.key ? updated : s)) },
    );
  }

  private replaceGroup(taskType: TaskType, patch: Partial<DeviationCatalogGroup>): void {
    this.groups = this.groups.map(g => (g.taskType === taskType ? { ...g, ...patch } : g));
  }

  private save(
    group: DeviationCatalogGroup,
    original: DeviationCatalogSignal,
    payload: UpsertDeviationRulePayload,
    onError?: () => void,
  ): void {
    this.rulesSvc.upsertRule(group.taskType, original.key, payload).subscribe({
      next: updated => { this.replaceSignal(group.taskType, updated); this.saved = true; },
      error: err => {
        this.replaceSignal(group.taskType, original);
        onError?.();
        this.showError(err?.error?.message ?? 'No se pudo guardar la regla.');
      },
    });
  }

  private showError(message: string): void {
    this.snackBar.open(message, '', { duration: 3000, panelClass: 'snack-error' });
  }
}
