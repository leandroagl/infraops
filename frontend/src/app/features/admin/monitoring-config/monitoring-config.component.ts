import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { tabIndexFromQuery, writeTabToQuery } from '../../../shared/utils/query-tabs';

const TABS = ['backups', 'red', 'prtg', 'vencimientos'] as const;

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

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    this.selectedIndex = tabIndexFromQuery(this.route, TABS);
  }

  onTabChange(index: number): void {
    this.selectedIndex = index;
    writeTabToQuery(this.router, this.route, TABS, index);
  }
}
