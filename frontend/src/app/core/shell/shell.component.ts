import { Component, DestroyRef, HostListener, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { AuthUser, UserRole } from '../models/auth.models';
import { TEAM_ROLES } from '../guards/team.guard';
import { AppNotificationsService } from '../services/app-notifications.service';

interface NavItem {
  route: string;
  label: string;
  icon: 'dashboard' | 'clients' | 'team' | 'tasks' | 'monitoring' | 'admin' | 'docs';
  /** Sin roles = lo ven todos. */
  roles?: UserRole[];
}

interface NavGroup {
  id: 'ops' | 'clients' | 'tools';
  title?: string;
  items: NavItem[];
}

/** Preferencia por navegador: sidebar contraído a íconos (mockup docs/mockups/sidebar-v3-collapse.html, variante D). */
export const SIDEBAR_COLLAPSED_KEY = 'infraops.sidebar.collapsed';
/** Cuánto dura la clase shell--animating: algo más que la transición CSS (220ms) para que termine entera. */
export const SIDEBAR_ANIMATION_MS = 300;

@Component({
    selector: 'app-shell',
    templateUrl: './shell.component.html',
    styleUrl: './shell.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ShellComponent implements OnInit {
  private readonly allGroups: NavGroup[] = [
    {
      id: 'ops',
      title: 'Operación',
      items: [
        { route: '/dashboard',     label: 'Dashboard',     icon: 'dashboard'     },
        { route: '/tasks',         label: 'Mis tareas',    icon: 'tasks'         },
        { route: '/monitoreo',     label: 'Monitoreo',     icon: 'monitoring'    },
      ],
    },
    {
      id: 'clients',
      items: [
        { route: '/clients', label: 'Clientes', icon: 'clients' },
        { route: '/equipo',  label: 'Equipo',   icon: 'team', roles: TEAM_ROLES },
      ],
    },
    {
      id: 'tools',
      items: [
        { route: '/docs',  label: 'Documentación', icon: 'docs'  },
        { route: '/admin', label: 'Admin',         icon: 'admin' },
      ],
    },
  ];

  /** Lo que ve el rol del usuario. */
  navGroups: NavGroup[] = [];

  get navItems(): NavItem[] { return this.navGroups.flatMap(g => g.items); }

  // Mes actual para el header de Operación, ej. "dic · 2026"
  readonly monthLabel = ShellComponent.buildMonthLabel(new Date());

  private readonly destroyRef = inject(DestroyRef);

  currentUser: AuthUser | null = null;
  // Modo pantalla (tele): sin sidenav ni notificaciones, solo el dashboard
  readonly isDisplay: boolean;
  // Sidebar contraído a íconos (tooltips activos solo en este modo)
  collapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
  // Transiciones activas solo mientras se contrae/expande (no en la carga inicial)
  animating = false;
  private animationTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly router: Router,
    private readonly auth: AuthService,
    private readonly appNotifications: AppNotificationsService,
  ) {
    this.setUser(this.auth.getCurrentUser());
    this.isDisplay = this.auth.isDisplay();
  }

  ngOnInit(): void {
    this.auth.user$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(user => this.setUser(user));

    if (!this.isDisplay) {
      this.appNotifications.startPolling();
      this.destroyRef.onDestroy(() => this.appNotifications.stopPolling());
    }
  }

  private setUser(user: AuthUser | null): void {
    this.currentUser = user;
    this.navGroups = this.allGroups.map(group => ({
      ...group,
      items: group.items.filter(item => !item.roles || (!!user && item.roles.includes(user.role))),
    }));
  }

  toggleCollapsed(): void {
    this.collapsed = !this.collapsed;
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(this.collapsed));

    this.animating = true;
    clearTimeout(this.animationTimer);
    this.animationTimer = setTimeout(() => { this.animating = false; }, SIDEBAR_ANIMATION_MS);
    // Sin updateContentMargins(): a mitad de la transición Material leería el ancho intermedio.
    // El margen del contenido lo fija la misma clase CSS que el ancho (ver shell.component.scss).
  }

  // Atajo "[" para contraer/expandir, ignorado mientras se escribe o con modificadores
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (this.isDisplay || event.key !== '[') return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"], [role="combobox"], [role="listbox"]')) return;
    this.toggleCollapsed();
  }

  get firstName(): string {
    return this.currentUser?.name?.trim().split(/\s+/)[0] ?? '';
  }

  isActive(route: string): boolean {
    return this.router.isActive(route, {
      paths: 'subset',
      queryParams: 'ignored',
      fragment: 'ignored',
      matrixParams: 'ignored',
    });
  }

  private static buildMonthLabel(date: Date): string {
    const month = new Intl.DateTimeFormat('es-AR', { month: 'short' }).format(date).replace('.', '');
    return `${month} · ${date.getFullYear()}`;
  }

  goToProfile(): void {
    this.router.navigate(['/profile']);
  }

  logout(): void {
    this.auth.logout();
  }
}
