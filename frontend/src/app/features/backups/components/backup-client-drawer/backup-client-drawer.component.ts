import { Component, Input, Output, EventEmitter } from '@angular/core';
import type { ClientBackup, BackupJobStatus } from '../../../../core/models/backup.models';

@Component({
  selector: 'app-backup-client-drawer',
  templateUrl: './backup-client-drawer.component.html',
  styleUrl: './backup-client-drawer.component.scss',
})
export class BackupClientDrawerComponent {
  @Input() client: ClientBackup | null = null;
  @Input() open = false;
  @Input() refreshing = false;
  @Output() closed = new EventEmitter<void>();
  @Output() refreshRequest = new EventEmitter<string>();

  get jobs(): BackupJobStatus[] { return this.client?.jobs ?? []; }

  get okCount(): number { return this.jobs.filter(j => j.lastResult === 'Success').length; }
  get warnCount(): number { return this.jobs.filter(j => j.lastResult === 'Warning').length; }
  get critCount(): number { return this.jobs.filter(j => j.lastResult === 'Failed').length; }
}
