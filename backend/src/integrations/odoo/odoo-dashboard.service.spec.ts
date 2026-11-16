import { Test } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { OdooDashboardService, SlaMetricStats } from './odoo-dashboard.service';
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

// Dispatch helper for the base mock: returns sensible defaults for each model/method
function baseMockDispatch(model: string, method: string, args: unknown[]): unknown {
  const domainStr = JSON.stringify((args as unknown[][])[0] ?? []);

  if (model === 'helpdesk.stage') {
    if (domainStr.includes('"fold"') || domainStr.includes("'fold'")) return [{ id: 200 }]; // folded stage
    return [{ id: 100 }]; // done stage
  }
  if (model === 'helpdesk.sla') return [{ id: 1 }]; // SLA policy for any stage name
  if (model === 'helpdesk.sla.status') return []; // no SLA records by default
  if (method === 'search_count') return 0;
  if (method === 'search_read') return [];
  return 0;
}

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
    rpc.callKw.mockImplementation(async (model, method, args) => baseMockDispatch(model, method, args));

    const result = await svc.getTicketStats();

    expect(result.createdToday).toBe(0);
    expect(result.closedToday).toBe(0);
    expect(result.openUnassigned).toBe(0);
    expect(result.satisfaction.avg).toBeNull();
    expect(result.satisfaction.total).toBe(0);
    expect(result.unassignedOverdue).toEqual([]);
    expect(result.overdueByTechnician).toEqual([]);
    // SLA metrics default to 100% when no records
    expect(result.slaFirstResponse.compliancePct).toBe(100);
    expect(result.slaFirstResponse.onTime).toBe(0);
    expect(result.slaFirstResponse.closedOverdue).toBe(0);
    expect(result.slaFirstResponse.openOverdue).toBe(0);
    expect(result.slaResolution.compliancePct).toBe(100);
  });

  it('computes slaFirstResponse correctly from helpdesk.sla.status records', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    rpc.callKw.mockImplementation(async (model, method, args) => {
      const domainStr = JSON.stringify((args as unknown[][])[0] ?? []);
      if (model === 'helpdesk.stage') {
        if (domainStr.includes('"fold"') || domainStr.includes("'fold'")) return [];
        return [{ id: 100 }];
      }
      if (model === 'helpdesk.sla') return [{ id: 10 }]; // SLA policy id=10
      if (model === 'helpdesk.sla.status') {
        const hasSlaId10 = domainStr.includes('10');
        if (!hasSlaId10) return [];
        // 3 on-time, 1 closed-overdue, 1 open-overdue (no reached_datetime + deadline passed)
        return [
          { deadline: '2026-11-01 10:00:00', reached_datetime: '2026-11-01 09:00:00' }, // on time
          { deadline: '2026-11-02 10:00:00', reached_datetime: '2026-11-02 09:30:00' }, // on time
          { deadline: '2026-11-03 10:00:00', reached_datetime: '2026-11-03 09:00:00' }, // on time
          { deadline: '2026-11-04 10:00:00', reached_datetime: '2026-11-04 11:00:00' }, // closed overdue
          { deadline: '2026-11-05 10:00:00', reached_datetime: false },                  // open overdue (past deadline)
        ];
      }
      if (method === 'search_count') return 0;
      return [];
    });

    const result = await svc.getTicketStats();

    expect(result.slaFirstResponse.onTime).toBe(3);
    expect(result.slaFirstResponse.closedOverdue).toBe(1);
    // compliancePct = round(3 / (3+1) * 100) = 75
    expect(result.slaFirstResponse.compliancePct).toBe(75);
    // The 5th record has no reached_datetime and deadline < now → openOverdue
    expect(result.slaFirstResponse.openOverdue).toBeGreaterThanOrEqual(1);
  });

  it('computes slaResolution separately from slaFirstResponse', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    // Two different SLA policies: id=20 for first response, id=30 for resolution
    rpc.callKw.mockImplementation(async (model, method, args) => {
      const domainStr = JSON.stringify((args as unknown[][])[0] ?? []);
      if (model === 'helpdesk.stage') {
        if (domainStr.includes('"fold"') || domainStr.includes("'fold'")) return [];
        return [{ id: 100 }];
      }
      if (model === 'helpdesk.sla') {
        // First call: stageInProgressName → id 20; second call: stageDoneName → id 30
        if (domainStr.includes('En curso')) return [{ id: 20 }];
        return [{ id: 30 }];
      }
      if (model === 'helpdesk.sla.status') {
        // Match on the exact JSON pattern for sla_id to avoid collisions with date substrings
        if (domainStr.includes('"in",[20]')) {
          // First response: 2 on-time
          return [
            { deadline: '2026-11-01 10:00:00', reached_datetime: '2026-11-01 09:00:00' },
            { deadline: '2026-11-02 10:00:00', reached_datetime: '2026-11-02 09:00:00' },
          ];
        }
        if (domainStr.includes('"in",[30]')) {
          // Resolution: 1 on-time, 1 closed-overdue
          return [
            { deadline: '2026-11-10 10:00:00', reached_datetime: '2026-11-09 10:00:00' },
            { deadline: '2026-11-10 10:00:00', reached_datetime: '2026-11-11 10:00:00' },
          ];
        }
        return [];
      }
      if (method === 'search_count') return 0;
      return [];
    });

    const result = await svc.getTicketStats();

    expect(result.slaFirstResponse.compliancePct).toBe(100);
    expect(result.slaFirstResponse.onTime).toBe(2);
    expect(result.slaResolution.compliancePct).toBe(50);
    expect(result.slaResolution.onTime).toBe(1);
    expect(result.slaResolution.closedOverdue).toBe(1);
  });

  it('excludes folded stages from openUnassigned count', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    const capturedDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.ticket') capturedDomains.push((args as unknown[][])[0]);
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    // The openUnassigned query should exclude both done stage (100) and folded stage (200)
    const unassignedQuery = capturedDomains.find(d => {
      const s = JSON.stringify(d);
      return s.includes('"user_id"') && s.includes('false') && s.includes('not in');
    });
    expect(unassignedQuery).toBeDefined();
    const queryStr = JSON.stringify(unassignedQuery);
    expect(queryStr).toContain('100'); // done stage excluded
    expect(queryStr).toContain('200'); // folded stage excluded
  });

  it('returns empty SLA metrics gracefully when no SLA policies are configured for a type', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.stage') return [{ id: 100 }];
      if (model === 'helpdesk.sla') return []; // no policies configured
      if (method === 'search_count') return 0;
      return [];
    });

    const result = await svc.getTicketStats();

    expect(result.slaFirstResponse).toEqual<SlaMetricStats>({
      compliancePct: 100, onTime: 0, closedOverdue: 0, openOverdue: 0,
    });
    expect(result.slaResolution).toEqual<SlaMetricStats>({
      compliancePct: 100, onTime: 0, closedOverdue: 0, openOverdue: 0,
    });
  });

  it('builds teamIds with only maintenance team when supportHelpdeskTeamId is null', async () => {
    const cfg = { ...baseCfg(), supportHelpdeskTeamId: null };
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(cfg);

    const capturedDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.ticket') capturedDomains.push((args as unknown[][])[0]);
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    const ticketDomainWithTeam = capturedDomains.find(d =>
      JSON.stringify(d).includes('"team_id"') || JSON.stringify(d).includes("'team_id'"),
    );
    expect(ticketDomainWithTeam).toBeDefined();
    const domainStr = JSON.stringify(ticketDomainWithTeam);
    expect(domainStr).toContain('7');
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
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.ticket') capturedDomains.push((args as unknown[][])[0]);
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    const domainStr = JSON.stringify(capturedDomains);
    expect(domainStr).toContain('7');
    expect(domainStr).toContain('2');
  });

  it('throws ServiceUnavailableException when helpdeskTeamId is null/0', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue({ ...baseCfg(), helpdeskTeamId: 0 as unknown as number, supportHelpdeskTeamId: null });
    rpc.callKw.mockResolvedValue([{ id: 100 }]);

    await expect(svc.getTicketStats()).rejects.toThrow(ServiceUnavailableException);
  });

  it('computes satisfaction avg correctly from ratings', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.stage') {
        const domainStr = JSON.stringify((args as unknown[][])[0] ?? []);
        if (domainStr.includes('"fold"') || domainStr.includes("'fold'")) return [];
        return [{ id: 100 }];
      }
      if (model === 'helpdesk.sla') return [{ id: 1 }];
      if (model === 'helpdesk.sla.status') return [];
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
