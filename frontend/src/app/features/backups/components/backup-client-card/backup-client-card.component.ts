import { Component, Input, Output, EventEmitter } from '@angular/core';
import type { ClientBackup } from '../../../../core/models/backup.models';

@Component({
  selector: 'app-backup-client-card',
  templateUrl: './backup-client-card.component.html',
  styleUrl: './backup-client-card.component.scss',
})
export class BackupClientCardComponent {
  @Input() client!: ClientBackup;
  @Input() selected = false;
  @Output() cardClick = new EventEmitter<ClientBackup>();

  get statusClass(): string {
    return `st-${this.client.status.replace('_', '-')}`;
  }

  get statusDotClass(): string {
    const map: Record<string, string> = {
      ok: 'ok',
      warn: 'warn',
      crit: 'crit',
      no_data: 'nd',
      disconnected: 'nd',
    };
    return map[this.client.status] ?? 'nd';
  }

  // Veeam es el proveedor por defecto y no lleva chip; los demás se indican una sola vez.
  get providerChips(): string[] {
    const chips: string[] = [];
    if (this.client.jobs.some(j => j.provider === 'JETBACKUP')) chips.push('JetBackup');
    if (this.client.jobs.some(j => j.provider === 'ACRONIS')) chips.push('Acronis');
    return chips;
  }

  get hasResults(): boolean {
    return this.client.jobs.some(j => j.lastResult !== null);
  }

  get hoursAgo(): string {
    if (!this.client.jobs.length) return '';
    const times = this.client.jobs
      .map(j => j.hoursAgo)
      .filter((h): h is number => h !== null);
    if (!times.length) return '';
    const max = Math.max(...times);
    return `hace ${Math.round(max)}h`;
  }
}
