import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DashboardService } from './dashboard.service';
import { DashboardStats } from './dashboard.models';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';

const mockSlaMetric = { compliancePct: 93, onTime: 28, closedOverdue: 2, openOverdue: 1 };

const mockStats: DashboardStats = {
  kpi: { createdToday: 3, createdThisMonth: 90, closedToday: 2, closedThisMonth: 85, unassigned: 1, slaResolutionPct: 93 },
  hours: { consumed: 60, contracted: 100, topClients: [] },
  satisfaction: {
    satisfactionPct: 80, total: 15,
    faces: { happy: { count: 12, pct: 80 }, neutral: { count: 2, pct: 13 }, unhappy: { count: 1, pct: 7 } },
  },
  openByStage: { total: 20, stages: [{ name: 'En curso', count: 20 }] },
  slaFirstResponse: mockSlaMetric,
  slaResolution: { compliancePct: 90, onTime: 27, closedOverdue: 3, openOverdue: 1 },
  unassignedOverdue: [],
  overdueByTechnician: [],
  refreshedAt: new Date().toISOString(),
};

describe('DashboardService', () => {
  let svc: DashboardService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
    imports: [],
    providers: [DashboardService, provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()]
});
    svc = TestBed.inject(DashboardService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('getStats() sends GET /api/dashboard/stats and returns DashboardStats', (done) => {
    svc.getStats().subscribe(result => {
      expect(result).toEqual(mockStats);
      done();
    });

    const req = httpMock.expectOne('/api/dashboard/stats');
    expect(req.request.method).toBe('GET');
    req.flush(mockStats);
  });
});
