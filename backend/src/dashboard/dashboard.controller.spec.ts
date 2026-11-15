import { Test } from '@nestjs/testing';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { DashboardStatsDto } from './dto/dashboard-stats.dto';

const mockStats: DashboardStatsDto = {
  kpi: { createdToday: 2, closedToday: 1, unassigned: 0, slaOpenOverduePct: 5 },
  hours: { consumed: 50, contracted: 100, topClients: [] },
  satisfaction: { avg: 4.5, total: 10, distribution: [], prevMonthAvg: 4.0 },
  sla: { compliancePct: 95, closedOnTime: 19, closedOverdue: 1, openOverdue: 0 },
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

  it('GET /dashboard/stats delegates to DashboardService.getStats and returns DashboardStatsDto', async () => {
    const result = await controller.getStats();
    expect(svc.getStats).toHaveBeenCalledTimes(1);
    expect(result).toEqual(mockStats);
  });
});
