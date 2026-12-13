import { Component, DestroyRef, HostListener, inject, OnInit, ViewChild } from '@angular/core';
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
  icon: 'dashboard' | 'clients' | 'tasks' | 'monitoring' | 'notifications' | 'backups' | 'alerts' | 'admin' | 'docs';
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
})
export class ShellComponent implements OnInit {
  readonly navGroups: NavGroup[] = [
    {
      id: 'ops',
      title: 'Operación',
      items: [
        { route: '/dashboard',     label: 'Dashboard',     icon: 'dashboard'     },
        { route: '/tasks',         label: 'Mis tareas',    icon: 'tasks'         },
        { route: '/monitoreo',     label: 'Monitoreo',     icon: 'monitoring'    },
        { route: '/notifications', label: 'Vencimientos',  icon: 'notifications' },
      ],
    },
    {
      id: 'clients',
      items: [{ route: '/clients', label: 'Clientes', icon: 'clients' }],
    },
    {
      id: 'tools',
      items: [
        { route: '/docs',  label: 'Documentación', icon: 'docs'  },
        { route: '/admin', label: 'Admin',         icon: 'admin' },
      ],
    },
  ];

  readonly navItems: NavItem[] = this.navGroups.flatMap(g => g.items);

  // Mes actual para el header de Operación, ej. "dic · 2026"
  readonly monthLabel = ShellComponent.buildMonthLabel(new Date());

  @ViewChild(MatSidenavContainer) private readonly sidenavContainer!: MatSidenavContainer;

  private readonly destroyRef = inject(DestroyRef);

  currentUser: AuthUser | null;
  clientContext: ClientSidenavContext | null = null;
  // Modo pantalla (tele): sin sidenav ni notificaciones, solo el dashboard
  readonly isDisplay: boolean;
  // Sidebar contraído a íconos (tooltips activos solo en este modo)
  collapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
  // Transiciones activas solo mientras se contrae/expande (no en la carga inicial ni en modo cliente)
  animating = false;
  private animationTimer?: ReturnType<typeof setTimeout>;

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
