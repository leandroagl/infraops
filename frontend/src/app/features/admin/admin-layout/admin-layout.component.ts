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
        { path: '/admin/reglas-desvio',  label: 'Reglas de desvío' },
        { path: '/admin/vencimientos',   label: 'Vencimientos'     },
        { path: '/admin/alertas',        label: 'Alertas'          },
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
      items: [{ path: '/admin/users', label: 'Usuarios' }],
    },
  ];
}
