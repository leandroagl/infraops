import { Component, DestroyRef, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { formatDate } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AutoTicketSchedule } from '../../../core/models/monitoring.models';
import { MonitoringService } from '../../../core/services/monitoring.service';
import { tabIndexFromQuery, writeTabToQuery } from '../../../shared/utils/query-tabs';

const TABS = ['backups', 'red', 'prtg', 'vencimientos'] as const;
const SOURCE_NAME: Record<AutoTicketSchedule['source'], string> = {
  BACKUP: 'Backups', NETWORK: 'Red', EXPIRATION: 'Vencimientos',
};

/** Admin → Monitoreo: config de tickets/alertas por fuente (Backups, Red, Vencimientos). */
@Component({
    selector: 'app-admin-monitoring-config',
    templateUrl: './monitoring-config.component.html',
    styleUrl: './monitoring-config.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MonitoringConfigComponent implements OnInit {
  selectedIndex = 0;
  /** null = sin leer o la lectura falló (la línea no se muestra). */
  schedules: AutoTicketSchedule[] | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly monitoring: MonitoringService,
    private readonly destroyRef: DestroyRef,
  ) {}

  ngOnInit(): void {
    this.selectedIndex = tabIndexFromQuery(this.route, TABS);
    this.monitoring.getAutoTicketSchedules().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (s) => (this.schedules = s),
      error: () => (this.schedules = null),
    });
  }

  sourceName(s: AutoTicketSchedule): string { return SOURCE_NAME[s.source]; }
  lastRun(s: AutoTicketSchedule): string {
    return s.lastSyncedAt ? formatDate(s.lastSyncedAt, 'dd/MM HH:mm', 'en-US') : '—';
  }

  onTabChange(index: number): void {
    this.selectedIndex = index;
    writeTabToQuery(this.router, this.route, TABS, index);
  }
}
