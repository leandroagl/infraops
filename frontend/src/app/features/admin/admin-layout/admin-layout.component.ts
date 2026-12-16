import { Component } from '@angular/core';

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
})
export class AdminLayoutComponent {
  readonly groups: AdminNavGroup[] = [
    {
      label: 'Plataforma',
      items: [{ path: '/admin/integraciones', label: 'Integraciones' }],
    },
    {
      label: 'Automatización',
      items: [
        { path: '/admin/mantenimientos', label: 'Mantenimientos'   },
        { path: '/admin/monitoreo',      label: 'Monitoreo'        },
      ],
    },
    {
      label: 'Por cliente',
      items: [
        { path: '/admin/backups',     label: 'Backups'     },
        { path: '/admin/sites-unifi', label: 'Sites UniFi' },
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
}
