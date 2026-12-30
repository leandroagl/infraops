import { ComponentFixture, TestBed, fakeAsync, tick, discardPeriodicTasks } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DashboardComponent } from './dashboard.component';
import { DashboardService } from './dashboard.service';
import { DashboardStats } from './dashboard.models';

const mockSlaMetric = { compliancePct: 88, onTime: 44, closedOverdue: 6, openOverdue: 3 };

const mockStats: DashboardStats = {
  kpi: { createdToday: 7, createdThisMonth: 214, closedToday: 5, closedThisMonth: 198, unassigned: 2, slaResolutionPct: 88 },
  hours: { consumed: 80, contracted: 160, topClients: [] },
  satisfaction: {
    satisfactionPct: 79, total: 20,
    faces: { happy: { count: 15, pct: 75 }, neutral: { count: 3, pct: 15 }, unhappy: { count: 2, pct: 10 } },
  },
  openByStage: {
    total: 34,
    stages: [{ name: 'En curso', count: 23 }, { name: 'Espera de cliente', count: 11 }],
  },
  slaFirstResponse: mockSlaMetric,
  slaResolution: { compliancePct: 85, onTime: 34, closedOverdue: 6, openOverdue: 2 },
  unassignedOverdue: [],
  overdueByTechnician: [],
  refreshedAt: new Date().toISOString(),
};

describe('DashboardComponent', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let component: DashboardComponent;
  let svc: jasmine.SpyObj<DashboardService>;
  let auth: jasmine.SpyObj<AuthService>;

  beforeEach(async () => {
    svc = jasmine.createSpyObj('DashboardService', ['getStats']);
    svc.getStats.and.returnValue(of(mockStats));
    auth = jasmine.createSpyObj('AuthService', ['logout']);

    await TestBed.configureTestingModule({
      declarations: [DashboardComponent],
      imports: [NoopAnimationsModule, MatButtonModule, MatTooltipModule],
      providers: [
        { provide: DashboardService, useValue: svc },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders without errors and loads stats on init', () => {
    expect(component).toBeTruthy();
    expect(svc.getStats).toHaveBeenCalledTimes(1);
    expect(component.stats).toEqual(mockStats);
  });

  it('shows kpi.createdToday value in the DOM', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('7');
  });

  it('shows kpi.createdThisMonth value in the DOM', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('214');
  });

  it('mantiene el último stats ante un error de refresh (no blanquea la TV)', fakeAsync(() => {
    expect(component.stats).toEqual(mockStats);
    svc.getStats.and.returnValue(throwError(() => new Error('network')));
    component.loadStats();
    tick();
    expect(component.error).toBeTrue();
    expect(component.stats).toEqual(mockStats);
  }));

  describe('sesión expirada (401)', () => {
    const unauthorized = new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' });

    it('marca sessionExpired ante un 401 y mantiene los últimos datos', fakeAsync(() => {
      svc.getStats.and.returnValue(throwError(() => unauthorized));
      component.loadStats();
      tick();
      expect(component.sessionExpired).toBeTrue();
      expect(component.stats).toEqual(mockStats);
    }));

    it('no marca sessionExpired ante errores de red o del backend', fakeAsync(() => {
      svc.getStats.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      component.loadStats();
      tick();
      expect(component.sessionExpired).toBeFalse();
      expect(component.error).toBeTrue();
    }));

    it('muestra el aviso de sesión expirada en pantalla', fakeAsync(() => {
      svc.getStats.and.returnValue(throwError(() => unauthorized));
      component.loadStats();
      tick();
      fixture.detectChanges();
      const banner: HTMLElement | null = fixture.nativeElement.querySelector('.session-expired');
      expect(banner?.textContent).toContain('Sesión expirada');
    }));

    it('reLogin() cierra la sesión para volver al login', () => {
      component.reLogin();
      expect(auth.logout).toHaveBeenCalled();
    });

    it('un refresh exitoso posterior limpia sessionExpired', fakeAsync(() => {
      svc.getStats.and.returnValue(throwError(() => unauthorized));
      component.loadStats();
      tick();
      svc.getStats.and.returnValue(of(mockStats));
      component.loadStats();
      tick();
      expect(component.sessionExpired).toBeFalse();
    }));
  });

  it('updateClock produce formato HH:MM:SS', () => {
    component.updateClock();
    expect(component.clockTime).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });

  it('hace polling cada 60 segundos', fakeAsync(() => {
    svc.getStats.calls.reset();
    const f = TestBed.createComponent(DashboardComponent);
    f.detectChanges();
    expect(svc.getStats).toHaveBeenCalledTimes(1);
    tick(60000);
    expect(svc.getStats).toHaveBeenCalledTimes(2);
    f.destroy();
    discardPeriodicTasks();
  }));

  it('particiona los stages en activos y en espera', () => {
    expect(component.activeStages().map(s => s.name)).toContain('En curso');
    expect(component.waitingStages().map(s => s.name)).toContain('Espera de cliente');
    expect(component.activeStages().map(s => s.name)).not.toContain('Espera de cliente');
  });

  it('getHoursPct refleja el % real sin tope (como el módulo de clientes)', () => {
    expect(component.getHoursPct(80, 160)).toBe(50);
    expect(component.getHoursPct(200, 160)).toBe(125); // excedente, no topa a 100
    expect(component.getHoursPct(0, 0)).toBe(0);
  });

  it('getHoursWidth topa el ancho de la barra a 100', () => {
    expect(component.getHoursWidth(80, 160)).toBe(50);
    expect(component.getHoursWidth(200, 160)).toBe(100);
  });

  describe('card de horas', () => {
    it('getClientPct no topa el % — excedente mayor a 100 (Button: 22/18 = 122%)', () => {
      expect(component.getClientPct({ clientId: 'x', name: 'Button', contracted: 18, consumed: 22 })).toBe(122);
    });

    it('un cliente excedido cae en warn/naranja, igual que el módulo de clientes', () => {
      expect(component.getHoursState(22, 18)).toBe('warn');
    });

    const makeClients = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ clientId: 'c' + i, name: 'C' + i, contracted: 100, consumed: i * 10 }));

    it('hiddenClientsCount cuenta los clientes que exceden el tope de 8 visibles', () => {
      component.stats = { ...mockStats, hours: { consumed: 0, contracted: 0, topClients: makeClients(11) } };
      expect(component.hiddenClientsCount()).toBe(3);
    });

    it('hiddenClientsCount es 0 con 8 o menos clientes', () => {
      component.stats = { ...mockStats, hours: { consumed: 0, contracted: 0, topClients: makeClients(8) } };
      expect(component.hiddenClientsCount()).toBe(0);
    });

    it('muestra el indicador de "+N más" cuando hay más de 8 clientes', () => {
      component.stats = { ...mockStats, hours: { consumed: 0, contracted: 0, topClients: makeClients(11) } };
      fixture.detectChanges();
      const more = (fixture.nativeElement as HTMLElement).querySelector('.hours-more');
      expect(more).toBeTruthy();
      expect(more?.textContent).toContain('3');
    });

    it('no muestra el indicador con 8 o menos clientes', () => {
      component.stats = { ...mockStats, hours: { consumed: 0, contracted: 0, topClients: makeClients(8) } };
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('.hours-more')).toBeNull();
    });

    it('sortedTopClients ordena por % de consumo descendente', () => {
      component.stats = {
        ...mockStats,
        hours: {
          consumed: 10, contracted: 100,
          topClients: [
            { clientId: 'a', name: 'A', contracted: 100, consumed: 20 }, // 20%
            { clientId: 'b', name: 'B', contracted: 100, consumed: 90 }, // 90%
            { clientId: 'c', name: 'C', contracted: 100, consumed: 50 }, // 50%
          ],
        },
      };
      expect(component.sortedTopClients().map(c => c.name)).toEqual(['B', 'C', 'A']);
    });

    describe('color según el día del mes (misma regla que Clientes)', () => {
      const on = (day: number) => jasmine.clock().mockDate(new Date(2026, 11, day, 12));
      beforeEach(() => jasmine.clock().install());
      afterEach(() => jasmine.clock().uninstall());

      it('compara lo usado con lo esperado a la fecha', () => {
        on(5);
        expect(component.getHoursState(0, 31)).toBe('ok');
        expect(component.getHoursState(5, 31)).toBe('ok');
        on(25);
        expect(component.getHoursState(0, 31)).toBe('crit');
        expect(component.getHoursState(5, 31)).toBe('low');
        expect(component.getHoursState(20, 31)).toBe('ok');
        expect(component.getHoursState(32, 31)).toBe('warn');
      });

      it('uso bajo se ve en celeste, en el total y en cada cliente', () => {
        on(25);
        component.stats = { ...mockStats, hours: { consumed: 5, contracted: 31, topClients: [
          { clientId: 'c1', name: 'ACME', contracted: 31, consumed: 5 },
        ] } };
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        for (const sel of ['.hours-consumed', '.hours-pct', '.client-hrs']) expect(el.querySelector(sel)?.classList).toContain('low');
        for (const sel of ['.hours-bar-fill', '.client-bar-fill']) {
          expect((el.querySelector(sel) as HTMLElement).style.background).toBe('var(--accent)');
        }
      });
    });
  });

  it('la card de SLA ya no muestra el conteo "en plazo"', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).not.toContain('en plazo');
  });

  it('getSlaColor returns correct class', () => {
    expect(component.getSlaColor(95)).toBe('ok');
    expect(component.getSlaColor(80)).toBe('warn');
    expect(component.getSlaColor(60)).toBe('crit');
  });

  it('getLastRefreshedLabel returns "justo ahora" for < 1 min ago', () => {
    const iso = new Date().toISOString();
    expect(component.getLastRefreshedLabel(iso)).toBe('justo ahora');
  });

  it('cancels in-flight subscription before making a new request', () => {
    const sub1 = jasmine.createSpyObj('Subscription', ['unsubscribe']);
    (component as unknown as { loadSubscription?: { unsubscribe: () => void } }).loadSubscription = sub1;
    svc.getStats.and.returnValue(of(mockStats));
    component.loadStats();
    expect(sub1.unsubscribe).toHaveBeenCalledTimes(1);
  });

  describe('pantalla completa', () => {
    afterEach(() => {
      Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
    });

    it('toggleFullscreen pide fullscreen sobre el contenedor cuando no está activo', () => {
      Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
      const shell = (fixture.nativeElement as HTMLElement).querySelector('.dashboard-shell') as HTMLElement;
      const req = spyOn(shell, 'requestFullscreen').and.returnValue(Promise.resolve());
      component.toggleFullscreen();
      expect(req).toHaveBeenCalled();
    });

    it('toggleFullscreen sale de fullscreen cuando ya está activo', () => {
      Object.defineProperty(document, 'fullscreenElement', { value: fixture.nativeElement, configurable: true });
      const exit = spyOn(document, 'exitFullscreen').and.returnValue(Promise.resolve());
      component.toggleFullscreen();
      expect(exit).toHaveBeenCalled();
    });

    it('onFullscreenChange sincroniza isFullscreen con document.fullscreenElement', () => {
      Object.defineProperty(document, 'fullscreenElement', { value: fixture.nativeElement, configurable: true });
      component.onFullscreenChange();
      expect(component.isFullscreen).toBeTrue();
      Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
      component.onFullscreenChange();
      expect(component.isFullscreen).toBeFalse();
    });

    it('muestra el botón de pantalla completa en la topbar', () => {
      const btn = (fixture.nativeElement as HTMLElement).querySelector('.topbar__fs-btn');
      expect(btn).toBeTruthy();
    });
  });

  describe('overdue by technician', () => {
    const tech = {
      userId: 1, name: 'Valen Perez', initials: 'VP', count: 8,
      firstResponseTickets: [501, 502],
      resolutionTickets: [501, 503, 504, 505, 506, 507, 508],
    };

    beforeEach(() => {
      component.stats = { ...mockStats, overdueByTechnician: [tech] };
      fixture.detectChanges();
    });

    it('renders one first-response and one resolution line per technician', () => {
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelectorAll('.tech-row').length).toBe(1);
      expect(el.querySelectorAll('.tech-sla--first').length).toBe(1);
      expect(el.querySelectorAll('.tech-sla--resolution').length).toBe(1);
    });

    it('shows the ticket ids as chips without links', () => {
      const el: HTMLElement = fixture.nativeElement;
      const ids = Array.from(el.querySelectorAll('.tech-sla--first .id-chip')).map(e => e.textContent?.trim());
      expect(ids).toEqual(['#501', '#502']);
      expect(el.querySelectorAll('.tech-row a, .tech-row button').length).toBe(0);
    });

    it('caps visible ids at 5 and shows a +N indicator for the rest', () => {
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelectorAll('.tech-sla--resolution .id-chip').length).toBe(5);
      expect(el.querySelector('.tech-sla--resolution .ticket-more')?.textContent?.trim()).toBe('+2');
      expect(el.querySelector('.tech-sla--first .ticket-more')).toBeNull();
    });

    it('shows the count of each SLA type', () => {
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.tech-sla--first .tech-count')?.textContent?.trim()).toBe('2');
      expect(el.querySelector('.tech-sla--resolution .tech-count')?.textContent?.trim()).toBe('7');
    });

    it('visibleTickets / hiddenTicketsCount respect the limit', () => {
      expect(component.visibleTickets([1, 2, 3, 4, 5, 6, 7])).toEqual([1, 2, 3, 4, 5]);
      expect(component.hiddenTicketsCount([1, 2, 3, 4, 5, 6, 7])).toBe(2);
      expect(component.hiddenTicketsCount([1, 2])).toBe(0);
    });

    it('getMaxOverdueCount is the largest single SLA-type count across technicians', () => {
      expect(component.getMaxOverdueCount()).toBe(7);
    });
  });
});
