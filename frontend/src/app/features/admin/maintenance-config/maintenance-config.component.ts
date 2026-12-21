import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { tabIndexFromQuery, writeTabToQuery } from '../../../shared/utils/query-tabs';

const TABS = ['planificacion', 'tipos', 'desvio'] as const;

/** Admin → Mantenimientos: planificación bimestral, tipos de tarea y reglas de desvío. */
@Component({
    selector: 'app-admin-maintenance-config',
    templateUrl: './maintenance-config.component.html',
    styleUrl: './maintenance-config.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MaintenanceConfigComponent implements OnInit {
  selectedIndex = 0;
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    this.selectedIndex = tabIndexFromQuery(this.route, TABS);
    // Links internos (ej. "Tipos de tarea →" desde Planificación) cambian solo el ?tab= sin recrear la página.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const tab = params.get('tab');
      this.selectedIndex = Math.max(0, tab ? TABS.indexOf(tab as typeof TABS[number]) : 0);
    });
  }

  onTabChange(index: number): void {
    this.selectedIndex = index;
    writeTabToQuery(this.router, this.route, TABS, index);
  }
}
