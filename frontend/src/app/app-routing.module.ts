import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AuthGuard } from './core/guards/auth.guard';
import { AdminGuard } from './core/guards/admin.guard';
import { TeamGuard } from './core/guards/team.guard';
import { ShellComponent } from './core/shell/shell.component';

const routes: Routes = [
  {
    path: 'login',
    loadChildren: () =>
      import('./features/auth/auth.module').then(m => m.AuthModule),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [AuthGuard],
    canActivateChild: [AuthGuard],
    children: [
      {
        path: 'dashboard',
        loadChildren: () =>
          import('./features/dashboard/dashboard.module').then(m => m.DashboardModule),
      },
      {
        path: 'clients',
        loadChildren: () =>
          import('./features/clients/clients.module').then(m => m.ClientsModule),
      },
      {
        path: 'equipo',
        canActivate: [TeamGuard],
        loadChildren: () =>
          import('./features/team/team.module').then(m => m.TeamModule),
      },
      {
        path: 'tasks',
        loadChildren: () =>
          import('./features/tasks/tasks.module').then(m => m.TasksModule),
      },
      {
        path: 'monitoreo',
        loadChildren: () =>
          import('./features/monitoring/monitoring.module').then(m => m.MonitoringModule),
      },
      // Vencimientos se ve en Monitoreo (fuente EXPIRATION); /notifications queda solo como redirect.
      { path: 'notifications', redirectTo: '/monitoreo?source=EXPIRATION', pathMatch: 'full' },
      {
        path: 'admin',
        // TL y Coordinación solo entran a Auditoría (Tickets Odoo): se chequea también al navegar entre secciones.
        canActivate: [AdminGuard],
        canActivateChild: [AdminGuard],
        loadChildren: () =>
          import('./features/admin/admin.module').then(m => m.AdminModule),
      },
      // Schedules pasó a Admin → Mantenimientos → Planificación (la generación del mes también está en /tasks).
      { path: 'schedules', redirectTo: '/admin/mantenimientos?tab=planificacion', pathMatch: 'full' },
      {
        path: 'profile',
        loadChildren: () =>
          import('./features/profile/profile.module').then(m => m.ProfileModule),
      },
      {
        path: 'docs',
        loadChildren: () =>
          import('./features/docs/docs.module').then(m => m.DocsModule),
      },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: '' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
