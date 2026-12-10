import { Component, OnInit } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { TaskConfigService } from '../../../core/services/task-config.service';
import { TaskTypeConfigDto } from '../../../core/models/task.models';
import { TaskEditDialogComponent } from './task-edit-dialog/task-edit-dialog.component';
import { formatMinutes } from '../../../shared/utils/time-format';

@Component({
  selector: 'app-task-config',
  templateUrl: './task-config.component.html',
  styleUrl: './task-config.component.scss',
})
export class TaskConfigComponent implements OnInit {
  configs: TaskTypeConfigDto[] = [];
  displayedColumns = ['taskType', 'defaultTimeMinutes', 'odooTags', 'ondraHosts', 'actions'];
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
