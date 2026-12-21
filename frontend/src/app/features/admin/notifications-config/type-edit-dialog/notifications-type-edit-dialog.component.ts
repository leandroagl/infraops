import { Component, Inject, OnInit, OnDestroy, ChangeDetectionStrategy } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { forkJoin, Subscription } from 'rxjs';
import { NotificationsService } from '../../../../core/services/notifications.service';
import {
  IntegrationConfigService,
  HelpdeskTeamDto,
  HelpdeskTagDto,
  HelpdeskSlaDto,
} from '../../../../core/services/integration-config.service';
import { ExpirationType, ExpirationTypeConfigEntry } from '../../../../core/models/notification.models';
import { TIME_PATTERN, minutesToTime, timeToMinutes } from '../../../../shared/utils/time-format';
import { expirationTypeLabel } from '../../../../shared/utils/task-labels';

@Component({
    selector: 'app-notifications-type-edit-dialog',
    templateUrl: './notifications-type-edit-dialog.component.html',
    styleUrls: ['./notifications-type-edit-dialog.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class NotificationsTypeEditDialogComponent implements OnInit, OnDestroy {
  teams: HelpdeskTeamDto[] = [];
  tags: HelpdeskTagDto[] = [];
  teamSlas: HelpdeskSlaDto[] = [];
  loading = true;
  loadingSlas = false;
  saving = false;

  private teamSub?: Subscription;

  form = new FormGroup({
    enabled:              new FormControl(false),
    helpdeskTeamId:       new FormControl<number | null>(null),
    daysAhead:            new FormControl(30, [Validators.required, Validators.min(1)]),
    taskName:             new FormControl(''),
    time:                 new FormControl('', [Validators.pattern(TIME_PATTERN)]),
    tagIds:               new FormControl<number[]>([]),
    ticketDescription:    new FormControl(''),
    timesheetDescription: new FormControl(''),
  });

  constructor(
    private dialogRef: MatDialogRef<NotificationsTypeEditDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { type: ExpirationType; entry: ExpirationTypeConfigEntry },
    private notificationsService: NotificationsService,
    private integrationConfigService: IntegrationConfigService,
  ) {}

  get typeLabel(): string { return expirationTypeLabel(this.data.type); }

  ngOnInit(): void {
    const { enabled, helpdeskTeamId, daysAhead, tagIds, taskName, defaultTimeMinutes, ticketDescription, timesheetDescription } = this.data.entry;

    this.form.patchValue({
      enabled,
      helpdeskTeamId,
      daysAhead,
      tagIds,
      taskName: taskName ?? '',
      time: defaultTimeMinutes != null ? minutesToTime(defaultTimeMinutes) : '',
      ticketDescription: ticketDescription ?? '',
      timesheetDescription: timesheetDescription ?? '',
    });

    forkJoin({
      teams: this.integrationConfigService.getHelpdeskTeams(),
      tags: this.integrationConfigService.getHelpdeskTags(),
    }).subscribe({
      next: ({ teams, tags }) => {
        this.teams = teams;
        this.tags = tags;
        this.loading = false;
        this.loadSlasForTeam(this.form.value.helpdeskTeamId ?? null);
      },
      error: () => { this.loading = false; },
    });

    this.teamSub = this.form.controls.helpdeskTeamId.valueChanges.subscribe(teamId => {
      this.loadSlasForTeam(teamId);
    });
  }

  ngOnDestroy(): void {
    this.teamSub?.unsubscribe();
  }

  private loadSlasForTeam(teamId: number | null): void {
    if (!teamId) { this.teamSlas = []; return; }
    this.loadingSlas = true;
    this.integrationConfigService.getHelpdeskSlas(teamId).subscribe({
      next: slas => { this.teamSlas = slas; this.loadingSlas = false; },
      error: () => { this.teamSlas = []; this.loadingSlas = false; },
    });
  }

  private static readonly DEFAULT_LABELS: Record<ExpirationType, string> = {
    asset_warranty: 'Garantía',
    certificate:    'Certificado',
    domain:         'Dominio',
    software:       'Licencia',
    service_review: 'Revisión de servicio',
  };

  private static readonly ITEM_PLACEHOLDERS: Record<ExpirationType, string> = {
    asset_warranty: 'servidor-01',
    certificate:    'cert.empresa.com',
    domain:         'empresa.com',
    software:       'Microsoft 365',
    service_review: 'Backup NAS',
  };

  get ticketTitlePreview(): string {
    const name = (this.form.value.taskName ?? '').trim()
      || NotificationsTypeEditDialogComponent.DEFAULT_LABELS[this.data.type];
    const item = NotificationsTypeEditDialogComponent.ITEM_PLACEHOLDERS[this.data.type];
    return `${name} – ${item}`;
  }

  get isValid(): boolean {
    const v = this.form.value;
    if (this.form.controls.daysAhead.invalid || this.form.controls.time.invalid) return false;
    return !v.enabled || !!v.helpdeskTeamId;
  }

  save(): void {
    if (!this.isValid) return;
    this.saving = true;

    const v = this.form.value;
    const time = v.time ?? '';

    const entry: ExpirationTypeConfigEntry = {
      enabled: v.enabled ?? false,
      helpdeskTeamId: v.helpdeskTeamId ?? null,
      daysAhead: v.daysAhead ?? 30,
      tagIds: v.tagIds ?? [],
      taskName: (v.taskName ?? '').trim() || null,
      defaultTimeMinutes: time ? timeToMinutes(time) : null,
      ticketDescription: (v.ticketDescription ?? '').trim() || null,
      timesheetDescription: (v.timesheetDescription ?? '').trim() || null,
    };

    this.notificationsService.patchTypeConfig(this.data.type, entry).subscribe({
      next: () => { this.saving = false; this.dialogRef.close(entry); },
      error: () => { this.saving = false; },
    });
  }

  cancel(): void {
    this.dialogRef.close(null);
  }
}
