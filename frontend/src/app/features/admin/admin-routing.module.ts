import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AdminLayoutComponent } from './admin-layout/admin-layout.component';
import { UsersComponent } from './users/users.component';
import { IntegracionesComponent } from './integraciones/integraciones.component';
import { TaskConfigComponent } from './task-config/task-config.component';
import { NotificationsConfigComponent } from './notifications-config/notifications-config.component';
import { BackupsConfigComponent } from './backups-config/backups-config.component';
import { DeviationRulesComponent } from './deviation-rules/deviation-rules.component';
import { UnifiSitesComponent } from './unifi-sites/unifi-sites.component';
import { AlertsConfigComponent } from './alerts-config/alerts-config.component';

export const adminRoutes: Routes = [
  {
    path: '',
    component: AdminLayoutComponent,
    children: [
      { path: 'users',            component: UsersComponent               },
      { path: 'integraciones',    component: IntegracionesComponent       },
      { path: 'mantenimientos',   component: TaskConfigComponent          },
      { path: 'reglas-desvio',    component: DeviationRulesComponent      },
      { path: 'vencimientos',     component: NotificationsConfigComponent },
      { path: 'backups',          component: BackupsConfigComponent       },
      { path: 'alertas',          component: AlertsConfigComponent        },
      { path: 'sites-unifi',      component: UnifiSitesComponent          },
      { path: 'red',              redirectTo: 'alertas',                  pathMatch: 'full' },
      { path: '',                 redirectTo: 'integraciones',            pathMatch: 'full' },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(adminRoutes)],
  exports: [RouterModule],
})
export class AdminRoutingModule {}
