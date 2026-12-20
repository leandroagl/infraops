import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AdminLayoutComponent } from './admin-layout/admin-layout.component';
import { AuditComponent } from './audit/audit.component';
import { UsersComponent } from './users/users.component';
import { IntegracionesComponent } from './integraciones/integraciones.component';
import { BackupsConfigComponent } from './backups-config/backups-config.component';
import { MaintenanceConfigComponent } from './maintenance-config/maintenance-config.component';
import { UnifiSitesComponent } from './unifi-sites/unifi-sites.component';
import { PrtgProbesComponent } from './prtg-probes/prtg-probes.component';
import { MonitoringConfigComponent } from './monitoring-config/monitoring-config.component';
import { SlaDigestConfigComponent } from './sla-digest-config/sla-digest-config.component';

export const adminRoutes: Routes = [
  {
    path: '',
    component: AdminLayoutComponent,
    children: [
      { path: 'users',            component: UsersComponent               },
      { path: 'auditoria',        component: AuditComponent               },
      { path: 'integraciones',    component: IntegracionesComponent       },
      { path: 'mantenimientos',   component: MaintenanceConfigComponent   },
      { path: 'monitoreo',        component: MonitoringConfigComponent    },
      { path: 'resumen-sla',      component: SlaDigestConfigComponent     },
      { path: 'backups',          component: BackupsConfigComponent       },
      { path: 'sites-unifi',      component: UnifiSitesComponent          },
      { path: 'prtg',             component: PrtgProbesComponent           },
      // Rutas viejas (antes de los tabs de Monitoreo y Mantenimientos): llevan al tab correspondiente.
      { path: 'reglas-desvio',    redirectTo: '/admin/mantenimientos?tab=desvio',  pathMatch: 'full' },
      { path: 'alertas',          redirectTo: '/admin/monitoreo?tab=red',          pathMatch: 'full' },
      { path: 'red',              redirectTo: '/admin/monitoreo?tab=red',          pathMatch: 'full' },
      { path: 'vencimientos',     redirectTo: '/admin/monitoreo?tab=vencimientos', pathMatch: 'full' },
      { path: '',                 redirectTo: 'integraciones',            pathMatch: 'full' },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(adminRoutes)],
  exports: [RouterModule],
})
export class AdminRoutingModule {}
