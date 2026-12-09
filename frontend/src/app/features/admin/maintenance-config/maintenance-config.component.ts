import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { tabIndexFromQuery, writeTabToQuery } from '../../../shared/utils/query-tabs';

const TABS = ['tipos', 'desvio'] as const;

/** Admin → Mantenimientos: tipos de tarea y reglas de desvío del drawer de mantenimiento. */
@Component({
  selector: 'app-admin-maintenance-config',
  templateUrl: './maintenance-config.component.html',
  styleUrl: './maintenance-config.component.scss',
})
export class MaintenanceConfigComponent implements OnInit {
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
