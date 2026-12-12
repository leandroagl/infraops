import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { MatDividerModule } from '@angular/material/divider';
import { MatMenuModule } from '@angular/material/menu';
import { BehaviorSubject, of } from 'rxjs';
import { By } from '@angular/platform-browser';
import { ShellComponent } from './shell.component';
import { AuthService } from '../services/auth.service';
import { AuthUser } from '../models/auth.models';
import { SidenavContextService, ClientSidenavContext } from '../services/sidenav-context.service';
import { AppNotificationsService } from '../services/app-notifications.service';

describe('ShellComponent', () => {
  let fixture: ComponentFixture<ShellComponent>;
  let clientSubject: BehaviorSubject<ClientSidenavContext | null>;
  let displayMode: boolean;
  let startPolling: jasmine.Spy;

  beforeEach(async () => {
    clientSubject = new BehaviorSubject<ClientSidenavContext | null>(null);
    displayMode = false;
    startPolling = jasmine.createSpy('startPolling');

    await TestBed.configureTestingModule({
      declarations: [ShellComponent],
      imports: [NoopAnimationsModule, MatMenuModule, MatDividerModule],
      providers: [
        {
          provide: Router,
          useValue: jasmine.createSpyObj('Router', { isActive: false, navigate: Promise.resolve(true) }),
        },
        {
          provide: AuthService,
          useValue: {
            getCurrentUser: () => null,
            isDisplay: () => displayMode,
            logout: jasmine.createSpy(),
            user$: of(null),
          },
        },
        {
          provide: SidenavContextService,
          useValue: { client$: clientSubject.asObservable() },
        },
        {
          provide: AppNotificationsService,
          useValue: { startPolling, stopPolling: () => {} },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();
  });

  it('muestra el nav global cuando no hay cliente activo', () => {
    const globalNav = fixture.nativeElement.querySelector('.sidebar__nav--global');
    expect(globalNav).toBeTruthy();
  });

  it('no muestra el nav de cliente cuando no hay cliente activo', () => {
    const clientNav = fixture.nativeElement.querySelector('.sidebar__nav--client');
    expect(clientNav).toBeFalsy();
  });

  it('muestra el nav de cliente cuando hay cliente activo', () => {
    clientSubject.next({ id: '1', name: 'ACME Corp' });
    fixture.detectChanges();
    const clientNav = fixture.nativeElement.querySelector('.sidebar__nav--client');
    expect(clientNav).toBeTruthy();
  });

  it('no muestra el nav global cuando hay cliente activo', () => {
    clientSubject.next({ id: '1', name: 'ACME Corp' });
    fixture.detectChanges();
    const globalNav = fixture.nativeElement.querySelector('.sidebar__nav--global');
    expect(globalNav).toBeFalsy();
  });

  it('usa mat-sidenav-container como contenedor principal', () => {
    const container = fixture.nativeElement.querySelector('mat-sidenav-container');
    expect(container).toBeTruthy();
  });

  it('no renderiza mat-toolbar', () => {
    expect(fixture.nativeElement.querySelector('mat-toolbar')).toBeFalsy();
  });

  it('muestra el logo y la campana en el header del sidenav', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('mat-sidenav .sb-head img.sb-logo[src="assets/img/infraops-logo.svg"]')).toBeTruthy();
    expect(el.querySelector('mat-sidenav .sb-head app-notification-bell')).toBeTruthy();
  });

  it('agrupa la nav en cards Operación, Clientes y Docs+Admin', () => {
    const labels = (sel: string) =>
      Array.from(fixture.nativeElement.querySelectorAll(`${sel} .nav-item`) as NodeListOf<HTMLElement>)
        .map(e => e.textContent!.trim());
    expect(labels('.sb-card--ops')).toEqual(['Dashboard', 'Mis tareas', 'Monitoreo', 'Vencimientos']);
    expect(labels('.sb-card--clients')).toEqual(['Clientes']);
    expect(labels('.sb-card--tools')).toEqual(['Documentación', 'Admin']);
  });

  it('el header de Operación muestra el mes actual', () => {
    const head: HTMLElement = fixture.nativeElement.querySelector('.sb-card--ops .sb-card__head');
    expect(head.textContent).toContain(fixture.componentInstance.monthLabel);
  });

  describe('monthLabel con fecha fija', () => {
    afterEach(() => jasmine.clock().uninstall());

    const labelAt = (date: Date): string => {
      jasmine.clock().install();
      jasmine.clock().mockDate(date);
      return TestBed.createComponent(ShellComponent).componentInstance.monthLabel;
    };

    it('diciembre → "dic · 2026"', () => {
      expect(labelAt(new Date(2026, 11, 10))).toBe('dic · 2026');
    });

    it('septiembre (abreviatura de 4 letras en es-AR) → sin punto', () => {
      expect(labelAt(new Date(2026, 8, 15))).toMatch(/^sept? · 2026$/);
    });
  });

  it('en modo cliente mantiene header y card de usuario', () => {
    clientSubject.next({ id: '1', name: 'ACME Corp' });
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.sb-head')).toBeTruthy();
    expect(el.querySelector('.sb-user')).toBeTruthy();
    expect(el.querySelector('.sb-card--ops')).toBeFalsy();
  });

  it('en modo cliente el link Volver vive dentro de la card de nav del cliente', () => {
    clientSubject.next({ id: '1', name: 'ACME Corp' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.sb-card.sidebar__nav--client .client-nav-item--back')).toBeTruthy();
  });

  it('aplica sidenav--wide en mat-sidenav cuando hay cliente activo', () => {
    clientSubject.next({ id: '1', name: 'ACME Corp' });
    fixture.detectChanges();
    const sidenav = fixture.nativeElement.querySelector('mat-sidenav');
    expect(sidenav?.classList.contains('sidenav--wide')).toBeTrue();
  });

  it('muestra la card de usuario en el sidenav', () => {
    const card: HTMLElement = fixture.nativeElement.querySelector('mat-sidenav .sb-user');
    expect(card).toBeTruthy();
    expect(card.querySelector('app-user-avatar')).toBeTruthy();
  });

  it('la card de usuario muestra solo el nombre, sin apellido', () => {
    fixture.componentInstance.currentUser = { name: 'Leandro Aguilera', role: 'ADMIN' } as AuthUser;
    fixture.detectChanges();
    const name: HTMLElement = fixture.nativeElement.querySelector('mat-sidenav .sb-user__name');
    expect(name.textContent?.trim()).toBe('Leandro');
  });

  it('no muestra el botón de logout en el sidebar', () => {
    const logoutBtn = fixture.nativeElement.querySelector('.nav-item--logout');
    expect(logoutBtn).toBeFalsy();
  });

  it('navItems incluye Monitoreo antes de Vencimientos', () => {
    const items = fixture.componentInstance.navItems;
    const idx = items.findIndex(i => i.route === '/monitoreo');
    expect(items[idx]).toEqual({ route: '/monitoreo', label: 'Monitoreo', icon: 'monitoring' });
    expect(items[idx + 1].label).toBe('Vencimientos');
  });

  it('el sidenav ya no lista Backups ni Alertas (reemplazadas por Monitoreo)', () => {
    const routes = fixture.componentInstance.navItems.map(i => i.route);
    expect(routes).not.toContain('/backups');
    expect(routes).not.toContain('/alertas');
  });

  it('el sidenav ya no lista Schedules (pasó a Admin → Mantenimientos → Planificación)', () => {
    const routes = fixture.componentInstance.navItems.map(i => i.route);
    expect(routes).not.toContain('/schedules');
  });

  it('goToProfile() navega a /profile', () => {
    const router = TestBed.inject(Router);
    fixture.componentInstance.goToProfile();
    expect(router.navigate).toHaveBeenCalledWith(['/profile']);
  });

  it('renderiza app-user-avatar con los datos del usuario autenticado', () => {
    const avatarEl = fixture.debugElement.query(By.css('app-user-avatar'));
    expect(avatarEl).toBeTruthy();
  });

  it('inicia el polling de notificaciones para roles que no son DISPLAY', () => {
    expect(startPolling).toHaveBeenCalled();
  });

  describe('modo pantalla (rol DISPLAY)', () => {
    let displayFixture: ComponentFixture<ShellComponent>;

    beforeEach(() => {
      displayMode = true;
      startPolling.calls.reset();
      displayFixture = TestBed.createComponent(ShellComponent);
      displayFixture.detectChanges();
    });

    it('no muestra el sidenav', () => {
      expect(displayFixture.nativeElement.querySelector('mat-sidenav')).toBeFalsy();
    });

    it('no muestra la campana de notificaciones', () => {
      expect(displayFixture.nativeElement.querySelector('app-notification-bell')).toBeFalsy();
    });

    it('no inicia el polling de notificaciones (el backend le responde 403)', () => {
      expect(startPolling).not.toHaveBeenCalled();
    });

    it('no renderiza toolbar ni card de usuario', () => {
      expect(displayFixture.nativeElement.querySelector('mat-toolbar')).toBeFalsy();
      expect(displayFixture.nativeElement.querySelector('.sb-user')).toBeFalsy();
    });

    it('sigue mostrando el contenido (router-outlet)', () => {
      expect(displayFixture.nativeElement.querySelector('router-outlet')).toBeTruthy();
    });
  });
});
