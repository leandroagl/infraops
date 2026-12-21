import { Component, Input, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { FormControl } from '@angular/forms';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { Client } from '../../../../core/models/client.models';
import { MonitoringSettings, MonitoringSettingsPatch } from '../../../../core/models/monitoring.models';
import { MonitoringCatalogSignal, MonitoringCatalogSource } from '../../../../core/models/monitoring-signal-rules.models';
import { ClientsService } from '../../../../core/services/clients.service';
import {
  HelpdeskTagDto, HelpdeskTeamDto, IntegrationConfigService,
} from '../../../../core/services/integration-config.service';
import { MonitoringService } from '../../../../core/services/monitoring.service';
import { MonitoringSignalRulesService } from '../../../../core/services/monitoring-signal-rules.service';
import { SignalRuleView, SignalRulesApi } from '../../signal-rules/signal-rules.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';

const SOURCE_UI: Record<MonitoringCatalogSource, { label: string; cardTitle: string; ticketsOf: string; color: string }> = {
  backup: { label: 'Backups', cardTitle: 'Veeam · JetBackup · Acronis', ticketsOf: 'backups', color: 'var(--bkp)' },
  network: { label: 'Red', cardTitle: 'UniFi', ticketsOf: 'red', color: 'var(--accent)' },
  prtg: { label: 'PRTG', cardTitle: 'PRTG', ticketsOf: 'PRTG', color: 'var(--srv)' },
};

/** Reglas de señales de una fuente de Monitoreo (Backups o Red): ruta del ticket + filas del catálogo. */
@Component({
    selector: 'app-source-rules',
    templateUrl: './source-rules.component.html',
    styleUrl: './source-rules.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SourceRulesComponent implements OnInit, OnDestroy {
  @Input() source: MonitoringCatalogSource = 'backup';

  readonly textVariables = ['{cliente}', '{señal}', '{detalle}'];

  signals: MonitoringCatalogSignal[] = [];
  teams: HelpdeskTeamDto[] = [];
  tags: HelpdeskTagDto[] = [];
  clients: Client[] = [];
  settings: MonitoringSettings | null = null;
  api!: SignalRulesApi;
  loading = false;
  loadError = false;
  saving = false;
  saved = false;

  /** mat-select no muestra la opción de valor null: el "por defecto" (helpdeskTeamId null) se representa con 0. */
  readonly DEFAULT_TEAM = 0;
  /** Nombre del equipo de Soporte de Integraciones → Odoo, al que van los tickets sin equipo elegido. */
  supportTeamName: string | null = null;

  readonly teamCtrl = new FormControl<number>(this.DEFAULT_TEAM, { nonNullable: true });
  readonly tagsCtrl = new FormControl<number[]>([], { nonNullable: true });

  private loadSub?: Subscription;
  private saveSub?: Subscription;

  constructor(
    private readonly monitoring: MonitoringService,
    private readonly rules: MonitoringSignalRulesService,
    private readonly integration: IntegrationConfigService,
    private readonly clientsSvc: ClientsService,
    private readonly toast: ToastService,
  ) {}

  get ui() { return SOURCE_UI[this.source]; }

  get activeCount(): number {
    return this.signals.filter(s => s.enabled).length;
  }

  ngOnInit(): void {
    this.loading = true;
    this.loadError = false;
    this.api = this.rules.asApi();
    this.loadSub?.unsubscribe();
    this.loadSub = forkJoin({
      teams: this.integration.getHelpdeskTeams().pipe(catchError(() => of([] as HelpdeskTeamDto[]))),
      tags: this.integration.getHelpdeskTags().pipe(catchError(() => of([] as HelpdeskTagDto[]))),
      odoo: this.integration.getOdoo().pipe(catchError(() => of(null))),
      clients: this.clientsSvc.getAll().pipe(catchError(() => of([] as Client[]))),
      settings: this.monitoring.getSettings(this.source),
      signals: this.rules.getCatalog(this.source),
    }).subscribe({
      next: ({ teams, tags, odoo, clients, settings, signals }) => {
        this.teams = teams;
        this.supportTeamName = teams.find(t => t.id === odoo?.supportHelpdeskTeamId)?.name ?? null;
        this.tags = tags;
        this.clients = [...clients].sort((a, b) => a.name.localeCompare(b.name));
        this.signals = signals;
        this.loading = false;
        this.applySettings(settings);
      },
      error: () => {
        this.loading = false;
        this.loadError = true;
      },
    });
  }

  ngOnDestroy(): void {
    this.loadSub?.unsubscribe();
    this.saveSub?.unsubscribe();
  }

  trackSignal = (_: number, s: MonitoringCatalogSignal): string => s.key;

  onTeamChange(teamId: number): void {
    this.save({ helpdeskTeamId: teamId === this.DEFAULT_TEAM ? null : teamId });
  }

  onTagsChange(tagIds: number[]): void {
    this.save({ tagIds });
  }

  /** Reemplazo inmutable de la señal editada, sin recargar. */
  onSignalChange(updated: SignalRuleView): void {
    this.signals = this.signals.map(s => (s.key === updated.key ? ({ ...s, ...updated } as MonitoringCatalogSignal) : s));
    this.saved = true;
  }

  private save(dto: MonitoringSettingsPatch): void {
    this.saving = true;
    this.teamCtrl.disable({ emitEvent: false });
    this.tagsCtrl.disable({ emitEvent: false });
    this.saveSub?.unsubscribe();
    this.saveSub = this.monitoring.patchSettings(this.source, dto).subscribe({
      next: settings => {
        this.endSaving();
        this.applySettings(settings);
        this.saved = true;
      },
      error: () => {
        this.endSaving();
        if (this.settings) this.applySettings(this.settings);
        this.toast.error('No se pudo guardar la ruta del ticket');
      },
    });
  }

  private endSaving(): void {
    this.saving = false;
    this.teamCtrl.enable({ emitEvent: false });
    this.tagsCtrl.enable({ emitEvent: false });
  }

  private applySettings(settings: MonitoringSettings): void {
    this.settings = settings;
    this.teamCtrl.setValue(settings.helpdeskTeamId ?? this.DEFAULT_TEAM, { emitEvent: false });
    this.tagsCtrl.setValue(settings.tagIds, { emitEvent: false });
  }
}
