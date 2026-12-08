import { Component, DestroyRef, inject, OnInit, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MatSidenavContainer } from '@angular/material/sidenav';
import { AuthService } from '../services/auth.service';
import { AuthUser } from '../models/auth.models';
import { SidenavContextService, ClientSidenavContext } from '../services/sidenav-context.service';
import { AppNotificationsService } from '../services/app-notifications.service';

interface NavItem {
  route: string;
  label: string;
  icon: 'dashboard' | 'clients' | 'tasks' | 'monitoring' | 'notifications' | 'backups' | 'alerts' | 'admin' | 'schedules' | 'docs';
}

@Component({
  selector: 'app-shell',
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit {
  readonly navItems: NavItem[] = [
    { route: '/dashboard',      label: 'Dashboard',    icon: 'dashboard'     },
    { route: '/clients',        label: 'Clientes',     icon: 'clients'       },
    { route: '/tasks',          label: 'Mis tareas',   icon: 'tasks'         },
    { route: '/monitoreo',       label: 'Monitoreo',    icon: 'monitoring'    },
    { route: '/notifications',  label: 'Vencimientos', icon: 'notifications' },
    { route: '/backups',        label: 'Backups',      icon: 'backups'       },
    { route: '/alertas',        label: 'Alertas',      icon: 'alerts'        },
    { route: '/admin',          label: 'Admin',        icon: 'admin'         },
    { route: '/schedules',      label: 'Schedules',    icon: 'schedules'     },
    { route: '/docs',           label: 'Documentación', icon: 'docs'         },
  ];

  @ViewChild(MatSidenavContainer) private readonly sidenavContainer!: MatSidenavContainer;

  private readonly destroyRef = inject(DestroyRef);

  currentUser: AuthUser | null;
  clientContext: ClientSidenavContext | null = null;
  // Modo pantalla (tele): sin sidenav ni notificaciones, solo el dashboard
  readonly isDisplay: boolean;

  constructor(
    private readonly router: Router,
    private readonly auth: AuthService,
    private readonly sidenavCtx: SidenavContextService,
    private readonly appNotifications: AppNotificationsService,
  ) {
    this.currentUser = this.auth.getCurrentUser();
    this.isDisplay = this.auth.isDisplay();
  }

  ngOnInit(): void {
    this.auth.user$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(user => { this.currentUser = user; });

    this.sidenavCtx.client$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(ctx => {
        this.clientContext = ctx;
        // mat-sidenav width cambia via CSS class; Angular Material no detecta
        // el cambio automáticamente en v17, forzamos el recálculo del margen.
        setTimeout(() => this.sidenavContainer?.updateContentMargins());
      });

    if (!this.isDisplay) {
      this.appNotifications.startPolling();
      this.destroyRef.onDestroy(() => this.appNotifications.stopPolling());
    }
  }

  isActive(route: string): boolean {
    return this.router.isActive(route, {
      paths: 'subset',
      queryParams: 'ignored',
      fragment: 'ignored',
      matrixParams: 'ignored',
    });
  }

  goToProfile(): void {
    this.router.navigate(['/profile']);
  }

  logout(): void {
    this.auth.logout();
  }
}
