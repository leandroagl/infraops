import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormControl } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { MonitoringSettings, MonitoringSettingsPatch } from '../../../../core/models/monitoring.models';
import {
  HelpdeskTagDto, HelpdeskTeamDto, IntegrationConfigService,
} from '../../../../core/services/integration-config.service';
import { MonitoringService } from '../../../../core/services/monitoring.service';

@Component({
  selector: 'app-backup-ticket-route',
  templateUrl: './backup-ticket-route.component.html',
  styleUrl: './backup-ticket-route.component.scss',
})
export class BackupTicketRouteComponent implements OnInit, OnDestroy {
  teams: HelpdeskTeamDto[] = [];
  tags: HelpdeskTagDto[] = [];
  settings: MonitoringSettings | null = null;
  loading = false;
  loadError = false;
  saving = false;
  /** Indicador "Cambios guardados" (mismo patrón que Reglas de desvío). */
  saved = false;

  readonly teamCtrl = new FormControl<number | null>(null);
  readonly tagsCtrl = new FormControl<number[]>([], { nonNullable: true });

  private loadSub?: Subscription;
  private saveSub?: Subscription;

  constructor(
    private readonly monitoring: MonitoringService,
    private readonly integration: IntegrationConfigService,
    private readonly snack: MatSnackBar,
  ) {}

  ngOnInit(): void {
    this.loading = true;
    this.loadError = false;
    this.loadSub?.unsubscribe();
    this.loadSub = forkJoin({
      teams: this.integration.getHelpdeskTeams().pipe(catchError(() => of([] as HelpdeskTeamDto[]))),
      tags: this.integration.getHelpdeskTags().pipe(catchError(() => of([] as HelpdeskTagDto[]))),
      settings: this.monitoring.getSettings('backup'),
    }).subscribe({
      next: ({ teams, tags, settings }) => {
        this.teams = teams;
        this.tags = tags;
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

  onTeamChange(helpdeskTeamId: number | null): void {
    this.save({ helpdeskTeamId });
  }

  onTagsChange(tagIds: number[]): void {
    this.save({ tagIds });
  }

  private save(dto: MonitoringSettingsPatch): void {
    this.saving = true;
    this.teamCtrl.disable({ emitEvent: false });
    this.tagsCtrl.disable({ emitEvent: false });
    this.saveSub?.unsubscribe();
    this.saveSub = this.monitoring.patchSettings('backup', dto).subscribe({
      next: settings => {
        this.endSaving();
        this.applySettings(settings);
        this.saved = true;
      },
      error: () => {
        this.endSaving();
        // Revertir los controles al último valor confirmado.
        if (this.settings) this.applySettings(this.settings);
        this.snack.open('No se pudo guardar la ruta del ticket', 'Cerrar', { duration: 4000 });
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
    this.teamCtrl.setValue(settings.helpdeskTeamId, { emitEvent: false });
    this.tagsCtrl.setValue(settings.tagIds, { emitEvent: false });
  }
}
