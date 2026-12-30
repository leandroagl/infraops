import { Component, HostBinding, inject, ChangeDetectionStrategy } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { ADMIN_AUDIT_PATH } from '../../../core/guards/admin.guard';
import { prefersReducedMotion } from '../../../shared/animations/motion';

interface AdminNavItem {
  path: string;
  label: string;
}

interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

@Component({
    selector: 'app-admin-layout',
    templateUrl: './admin-layout.component.html',
    styleUrl: './admin-layout.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AdminLayoutComponent {
  /** Con "reducir movimiento" del SO se apagan las animaciones de Angular de todas las secciones. */
  @HostBinding('@.disabled') readonly reducedMotion = prefersReducedMotion();

  private readonly auth = inject(AuthService);

  private readonly allGroups: AdminNavGroup[] = [
    {
      label: 'Plataforma',
      items: [{ path: '/admin/integraciones', label: 'Integraciones' }],
    },
    {
      label: 'Automatización',
      items: [
        { path: '/admin/mantenimientos', label: 'Mantenimientos'   },
        { path: '/admin/monitoreo',      label: 'Monitoreo'        },
        { path: '/admin/resumen-sla',    label: 'Resumen SLA'      },
      ],
    },
    {
      label: 'Por cliente',
      items: [
        { path: '/admin/backups',     label: 'Backups'     },
        { path: '/admin/sites-unifi', label: 'Sites UniFi' },
        { path: '/admin/prtg',        label: 'PRTG'        },
      ],
    },
    {
      label: 'Acceso',
      items: [
        { path: '/admin/users',     label: 'Usuarios'  },
        { path: '/admin/auditoria', label: 'Auditoría' },
      ],
    },
  ];

  /** ADMIN ve todo; TL y Coordinación solo Auditoría (ver AdminGuard). */
  readonly groups: AdminNavGroup[] = this.auth.getCurrentUser()?.role === 'ADMIN'
    ? this.allGroups
    : this.allGroups
      .map(g => ({ ...g, items: g.items.filter(i => i.path === ADMIN_AUDIT_PATH) }))
      .filter(g => g.items.length > 0);
}
