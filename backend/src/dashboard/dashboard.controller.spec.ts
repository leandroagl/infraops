import { Test } from '@nestjs/testing';
import { DISPLAY_ALLOWED_KEY } from '../auth/decorators/display-allowed.decorator';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { DashboardStatsDto } from './dto/dashboard-stats.dto';

const mockStats: DashboardStatsDto = {
  kpi: { createdToday: 2, createdThisMonth: 30, closedToday: 1, closedThisMonth: 25, unassigned: 0, slaResolutionPct: 90 },
  hours: { consumed: 50, contracted: 100, topClients: [] },
  satisfaction: {
    satisfactionPct: 80,
    total: 10,
    faces: { happy: { count: 8, pct: 80 }, neutral: { count: 1, pct: 10 }, unhappy: { count: 1, pct: 10 } },
  },
  openByStage: { total: 0, stages: [] },
  slaFirstResponse: { compliancePct: 95, onTime: 19, closedOverdue: 1, openOverdue: 0 },
  slaResolution: { compliancePct: 90, onTime: 18, closedOverdue: 2, openOverdue: 1 },
  unassignedOverdue: [],
  overdueByTechnician: [],
  refreshedAt: new Date().toISOString(),
};

describe('DashboardController', () => {
  let controller: DashboardController;
  let svc: jest.Mocked<DashboardService>;

  beforeEach(async () => {
    svc = { getStats: jest.fn().mockResolvedValue(mockStats) } as unknown as jest.Mocked<DashboardService>;

    const module = await Test.createTestingModule({
      controllers: [DashboardController],
      providers: [{ provide: DashboardService, useValue: svc }],
    }).compile();

    controller = module.get(DashboardController);
  });

  it('GET /dashboard/stats está habilitado para el rol DISPLAY', () => {
    expect(
      Reflect.getMetadata(DISPLAY_ALLOWED_KEY, DashboardController.prototype.getStats),
    ).toBe(true);
  });

  it('GET /dashboard/stats delegates to DashboardService.getStats and returns DashboardStatsDto', async () => {
    const result = await controller.getStats();
    expect(svc.getStats).toHaveBeenCalledTimes(1);
    expect(result).toEqual(mockStats);
  });
});
