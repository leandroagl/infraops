import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

const TABS = ['backups', 'red', 'vencimientos'] as const;

/** Admin → Monitoreo: config de tickets/alertas por fuente (Backups, Red, Vencimientos). */
@Component({
  selector: 'app-admin-monitoring-config',
  templateUrl: './monitoring-config.component.html',
  styleUrl: './monitoring-config.component.scss',
})
export class MonitoringConfigComponent implements OnInit {
  selectedIndex = 0;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    const tab = this.route.snapshot.queryParamMap.get('tab');
    this.selectedIndex = Math.max(0, TABS.indexOf(tab as (typeof TABS)[number]));
  }

  onTabChange(index: number): void {
    this.selectedIndex = index;
    this.router.navigate([], { relativeTo: this.route, queryParams: { tab: TABS[index] }, replaceUrl: true });
  }
}
