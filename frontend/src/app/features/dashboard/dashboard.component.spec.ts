import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { DashboardComponent } from './dashboard.component';
import { DashboardService } from './dashboard.service';
import { DashboardStats } from './dashboard.models';

const mockSlaMetric = { compliancePct: 88, onTime: 44, closedOverdue: 6, openOverdue: 3 };

const mockStats: DashboardStats = {
  kpi: { createdToday: 7, closedToday: 5, unassigned: 2, slaResolutionPct: 88 },
  hours: { consumed: 80, contracted: 160, topClients: [] },
  satisfaction: { avg: 4.1, total: 20, distribution: [], prevMonthAvg: 3.8 },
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

  beforeEach(async () => {
    svc = jasmine.createSpyObj('DashboardService', ['getStats']);
    svc.getStats.and.returnValue(of(mockStats));

    await TestBed.configureTestingModule({
      declarations: [DashboardComponent],
      imports: [NoopAnimationsModule],
      providers: [{ provide: DashboardService, useValue: svc }],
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

  it('shows kpi.closedToday value in the DOM', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('5');
  });

  it('sets error flag on service failure', fakeAsync(() => {
    svc.getStats.and.returnValue(throwError(() => new Error('network')));
    component.loadStats();
    tick();
    expect(component.error).toBeTrue();
    expect(component.stats).toBeNull();
  }));

  it('getHoursPct returns capped percentage', () => {
    expect(component.getHoursPct(80, 160)).toBe(50);
    expect(component.getHoursPct(200, 160)).toBe(100);
    expect(component.getHoursPct(0, 0)).toBe(0);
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
});
