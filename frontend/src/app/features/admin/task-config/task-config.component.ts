import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { TaskConfigService } from '../../../core/services/task-config.service';
import { TaskType, TaskTypeConfigDto } from '../../../core/models/task.models';
import { TaskEditDialogComponent } from './task-edit-dialog/task-edit-dialog.component';
import { formatMinutes } from '../../../shared/utils/time-format';
import { typeColor } from '../../../shared/utils/task-labels';

export interface TaskConfigSummary {
  total: number;
  withTime: number;
  withTags: number;
  unconfigured: number;
}

@Component({
    selector: 'app-task-config',
    templateUrl: './task-config.component.html',
    styleUrl: './task-config.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TaskConfigComponent implements OnInit {
  configs: TaskTypeConfigDto[] = [];
  loading = true;

  constructor(
    private taskConfigService: TaskConfigService,
    private dialog: MatDialog,
  ) {}

  ngOnInit(): void {
    this.taskConfigService.getAll().subscribe({
      next: configs => { this.configs = configs; this.loading = false; },
      error: () => { this.loading = false; },
    });
  }

  openEdit(config: TaskTypeConfigDto): void {
    this.dialog.open(TaskEditDialogComponent, { data: { config }, panelClass: 'dlg-lg', maxWidth: '92vw' })
      .afterClosed()
      .subscribe((updated: TaskTypeConfigDto | null) => {
        if (updated) this.onConfigUpdated(updated);
      });
  }

  onConfigUpdated(updated: TaskTypeConfigDto): void {
    this.configs = this.configs.map(c =>
      c.taskType === updated.taskType ? { ...updated } : c
    );
  }

  get summary(): TaskConfigSummary {
    const withTime = this.configs.filter(c => c.defaultTimeMinutes != null).length;
    return {
      total: this.configs.length,
      withTime,
      withTags: this.configs.filter(c => c.odooTagNames.length > 0).length,
      unconfigured: this.configs.length - withTime,
    };
  }

  typeColor(type: TaskType): string {
    return typeColor(type);
  }

  /** Texto propio = cargado y distinto del default del tipo. */
  isCustomText(text: string | null, defaultText: string | undefined): boolean {
    return !!text && text !== defaultText;
  }

  trackConfig = (_: number, c: TaskTypeConfigDto): string => c.taskType;

  formatMinutes(minutes: number | null): string {
    return formatMinutes(minutes);
  }

  readonly taskTypeLabels: Partial<Record<string, string>> = {
    SERVER_HOST_MAINTENANCE:    'Hosts VMware / BMC',
    WINDOWS_DOMAIN_MAINTENANCE: 'Servidores Windows',
    QNAP_MAINTENANCE:           'QNAP / NAS',
    VEEAM_BACKUP:               'Veeam Backup',
    ROUTER_MAINTENANCE:         'Router / Firewall',
    TERMINAL_MAINTENANCE:       'Terminales',
    SITE_VISIT:                 'Visita presencial',
    AV_CONTROL:                 'Control de antivirus',
    UPS_CONTROL:                'Control de UPS',
    ENDPOINT_INVENTORY:         'Inventario de endpoints',
  };
}
