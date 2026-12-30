import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { tabIndexFromQuery, writeTabToQuery } from '../../../shared/utils/query-tabs';

const ADMIN_TABS = ['accesos', 'tickets'] as const;
const AUDIT_ONLY_TABS = ['tickets'] as const;

/**
 * Admin → Auditoría: tabs Accesos (logins, IPs, ABM; solo ADMIN) y Tickets Odoo
 * (registro de tickets que abre InfraOps; también TL y Coordinación).
 */
@Component({
    selector: 'app-audit',
    templateUrl: './audit.component.html',
    styleUrl: './audit.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AuditComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly isAdmin = inject(AuthService).getCurrentUser()?.role === 'ADMIN';
  private readonly tabs: readonly string[] = this.isAdmin ? ADMIN_TABS : AUDIT_ONLY_TABS;
  selectedIndex = 0;

  get subtitle(): string {
    return this.tabs[this.selectedIndex] === 'accesos'
      ? 'Logins, bloqueos, cambios de contraseña, ABM de usuarios y cambios de integraciones.'
      : 'Tickets que InfraOps abrió en Odoo: origen, quién y cuándo. El seguimiento sigue en Odoo.';
  }

  ngOnInit(): void {
    this.selectedIndex = tabIndexFromQuery(this.route, this.tabs);
  }

  onTabChange(index: number): void {
    this.selectedIndex = index;
    writeTabToQuery(this.router, this.route, this.tabs, index);
  }
}
