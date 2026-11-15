import { Test } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { OdooDashboardService } from './odoo-dashboard.service';
import { OdooSystemRpcService } from './odoo-system-rpc.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

const baseCfg = () => ({
  url: 'https://test.odoo.com', db: 'test', username: 'bot', apiKey: 'key',
  helpdeskTeamId: 7,
  supportHelpdeskTeamId: null,
  expirationsHelpdeskTeamId: 9,
  expirationsTicketDaysAhead: 30,
  expirationsTagIds: [],
  expirationsTypeConfigs: null,
  stageInProgressName: 'En curso',
  stageNotDoneName: 'No realizadas',
  stageDoneName: 'Hecho',
});

describe('OdooDashboardService', () => {
  let svc: OdooDashboardService;
  let rpc: jest.Mocked<OdooSystemRpcService>;
  let cfgSvc: jest.Mocked<IntegrationConfigService>;

  beforeEach(async () => {
    rpc = { callKw: jest.fn() } as unknown as jest.Mocked<OdooSystemRpcService>;
    cfgSvc = { getOdooConfigDecrypted: jest.fn() } as unknown as jest.Mocked<IntegrationConfigService>;

    const module = await Test.createTestingModule({
      providers: [
        OdooDashboardService,
        { provide: OdooSystemRpcService, useValue: rpc },
        { provide: IntegrationConfigService, useValue: cfgSvc },
      ],
    }).compile();

    svc = module.get(OdooDashboardService);
  });

  it('returns zeros and null satisfaction when no tickets exist', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    // resolveClosedStageIds → returns stage id 100
    rpc.callKw.mockImplementation(async (model: string, method: string) => {
      if (model === 'helpdesk.stage' && method === 'search_read') return [{ id: 100 }];
      if (method === 'search_count') return 0;
      if (method === 'search_read') return [];
      return 0;
    });

    const result = await svc.getTicketStats();

    expect(result.createdToday).toBe(0);
    expect(result.closedToday).toBe(0);
    expect(result.openUnassigned).toBe(0);
    expect(result.slaOpenOverduePct).toBe(0);
    expect(result.satisfaction.avg).toBeNull();
    expect(result.satisfaction.total).toBe(0);
    expect(result.unassignedOverdue).toEqual([]);
    expect(result.overdueByTechnician).toEqual([]);
  });

  it('excludes tickets without sla_deadline from overdue metrics', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model: string, method: string, args: unknown[]) => {
      if (model === 'helpdesk.stage' && method === 'search_read') return [{ id: 100 }];
      if (method === 'search_count') return 0;
      // openWithSla: search_read on helpdesk.ticket with sla_deadline != false → returns empty
      if (model === 'helpdesk.ticket' && method === 'search_read') {
        const domain = (args as unknown[][])[0] as unknown[];
        const hasSlaFilter = JSON.stringify(domain).includes('sla_deadline');
        if (hasSlaFilter) return [];
        return [];
      }
      return [];
    });

    const result = await svc.getTicketStats();

    expect(result.slaOpenOverduePct).toBe(0);
    expect(result.sla.openOverdue).toBe(0);
  });

  it('builds teamIds with only maintenance team when supportHelpdeskTeamId is null', async () => {
    const cfg = { ...baseCfg(), supportHelpdeskTeamId: null };
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(cfg);

    const capturedDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model: string, method: string, args: unknown[]) => {
      if (model === 'helpdesk.ticket') capturedDomains.push((args as unknown[][])[0]);
      if (model === 'helpdesk.stage' && method === 'search_read') return [{ id: 100 }];
      if (method === 'search_count') return 0;
      if (method === 'search_read') return [];
      return 0;
    });

    await svc.getTicketStats();

    // At least one helpdesk.ticket query should use team_id filter with exactly [7]
    const ticketDomainWithTeam = capturedDomains.find(d =>
      JSON.stringify(d).includes('"team_id"') || JSON.stringify(d).includes("'team_id'")
    );
    expect(ticketDomainWithTeam).toBeDefined();
    const domainStr = JSON.stringify(ticketDomainWithTeam);
    // Should contain helpdeskTeamId (7) in an array — not supportHelpdeskTeamId
    expect(domainStr).toContain('7');
    // The in-filter array should have exactly one element [7]
    const match = domainStr.match(/"in",\[(\d+(?:,\d+)*)\]/);
    if (match) {
      const teamIds = match[1].split(',').map(Number);
      expect(teamIds).toEqual([7]);
    }
  });

  it('includes both team IDs when supportHelpdeskTeamId is set', async () => {
    const cfg = { ...baseCfg(), supportHelpdeskTeamId: 2 };
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(cfg);

    const capturedDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model: string, method: string, args: unknown[]) => {
      if (model === 'helpdesk.ticket') capturedDomains.push((args as unknown[][])[0]);
      if (model === 'helpdesk.stage' && method === 'search_read') return [{ id: 100 }];
      if (method === 'search_count') return 0;
      if (method === 'search_read') return [];
      return 0;
    });

    await svc.getTicketStats();

    const domainStr = JSON.stringify(capturedDomains);
    // Should contain both team IDs
    expect(domainStr).toContain('7');
    expect(domainStr).toContain('2');
  });

  it('throws ServiceUnavailableException when helpdeskTeamId is null/0', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue({ ...baseCfg(), helpdeskTeamId: 0 as unknown as number, supportHelpdeskTeamId: null });
    rpc.callKw.mockResolvedValue([{ id: 100 }]);

    await expect(svc.getTicketStats()).rejects.toThrow(ServiceUnavailableException);
  });

  it('skips tickets without sla_deadline in SLA compliance calculation', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model: string, method: string) => {
      if (model === 'helpdesk.stage' && method === 'search_read') return [{ id: 100 }];
      if (model === 'helpdesk.ticket' && method === 'search_read') {
        // closedThisMonth: return one ticket with sla_deadline = false (no SLA) and one with real SLA, closed on time
        return [
          { id: 1, sla_deadline: false, write_date: '2026-11-10 10:00:00' },
          { id: 2, sla_deadline: '2026-11-15 12:00:00', write_date: '2026-11-14 11:00:00' },
        ];
      }
      if (method === 'search_count') return 0;
      return [];
    });

    const result = await svc.getTicketStats();

    // Only ticket #2 is eligible (has sla_deadline); it was closed before deadline → closedOnTime=1, closedOverdue=0
    expect(result.sla.closedOnTime).toBe(1);
    expect(result.sla.closedOverdue).toBe(0);
    expect(result.sla.compliancePct).toBe(100);
  });

  it('computes satisfaction avg correctly from ratings', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model: string, method: string) => {
      if (model === 'helpdesk.stage' && method === 'search_read') return [{ id: 100 }];
      if (model === 'rating.rating' && method === 'search_read') return [
        { rating: 5 }, { rating: 5 }, { rating: 4 }, { rating: 3 }, { rating: 1 },
      ];
      if (method === 'search_count') return 0;
      if (method === 'search_read') return [];
      return 0;
    });

    const result = await svc.getTicketStats();

    expect(result.satisfaction.total).toBe(5);
    expect(result.satisfaction.avg).toBe(3.6); // (5+5+4+3+1)/5
    const fiveStars = result.satisfaction.distribution.find(d => d.stars === 5);
    expect(fiveStars?.count).toBe(2);
    expect(fiveStars?.pct).toBe(40);
  });
});
