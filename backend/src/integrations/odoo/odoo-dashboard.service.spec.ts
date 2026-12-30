import { Test } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { OdooDashboardService, SlaMetricStats } from './odoo-dashboard.service';
import { OdooSystemRpcService } from './odoo-system-rpc.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

const baseCfg = () => ({
  url: 'https://test.odoo.com', db: 'test', username: 'bot', apiKey: 'key',
  helpdeskTeamId: 7,
  supportHelpdeskTeamId: null,
  stageInProgressName: 'En curso',
  stageNotDoneName: 'No realizadas',
  stageDoneName: 'Hecho',
  supportStageDoneName: 'Solved',
});

// helpdesk.sla devuelve [id, stage_id: [stageId, stageName]] — un policy por stage
// stageId=5: stage de primera respuesta (no es is_close)
// stageId=100: stage de resolución (es is_close, mismo id que devuelve el mock de helpdesk.stage)
const BASE_SLA_POLICIES = [
  { id: 11, stage_id: [5, 'In Progress'] }, // primera respuesta (stageId=5, no es close)
  { id: 22, stage_id: [100, 'Hecho']     }, // resolución (stageId=100, es close)
];

function baseMockDispatch(model: string, method: string, args: unknown[]): unknown {
  const domainStr = JSON.stringify((args as unknown[][])[0] ?? []);

  if (model === 'helpdesk.stage') {
    // resolveAllStageData hace una sola query con fields: id, name, sequence, fold
    return [
      { id: 5, name: 'En curso', sequence: 5, fold: false },
      { id: 100, name: 'Hecho', sequence: 20, fold: false },
      { id: 200, name: 'Cerrado Plegado', sequence: 99, fold: true },
    ];
  }
  if (model === 'helpdesk.sla') return BASE_SLA_POLICIES;
  if (model === 'helpdesk.sla.status') return [];
  if (method === 'formatted_read_group') return [];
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

  it('cuenta las cerradas hoy por close_date y no por write_date', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model, method, args) => baseMockDispatch(model, method, args));

    await svc.getTicketStats();

    const closedCall = rpc.callKw.mock.calls.find(([model, method, args]) =>
      model === 'helpdesk.ticket' && method === 'search_count'
      && JSON.stringify(args).includes('"stage_id","in",[100]'));
    expect(closedCall).toBeDefined();
    const domain = JSON.stringify(closedCall![2]);
    expect(domain).toContain('"close_date",">="');
    expect(domain).not.toContain('write_date');
  });

  it('resuelve las cerradas por el stage done del equipo de Soporte, no por el de Mantenimientos', async () => {
    // Soporte seteado: debe usar supportStageDoneName ("Solved"), no stageDoneName ("Hecho"),
    // y nunca el stage Cancelled (también folded) para las cerradas.
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue({
      ...baseCfg(), supportHelpdeskTeamId: 2, supportStageDoneName: 'Solved',
    });
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.stage') {
        return [
          { id: 30, name: 'New',       sequence: 0, fold: false },
          { id: 40, name: 'Solved',    sequence: 8, fold: true  },
          { id: 50, name: 'Cancelled', sequence: 9, fold: true  },
        ];
      }
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    const closedCalls = rpc.callKw.mock.calls.filter(([model, method, args]) =>
      model === 'helpdesk.ticket' && method === 'search_count'
      && JSON.stringify(args).includes('close_date'));
    expect(closedCalls.length).toBeGreaterThan(0);
    for (const call of closedCalls) {
      const domain = JSON.stringify(call[2]);
      expect(domain).toContain('"stage_id","in",[40]'); // Solved
      expect(domain).not.toContain('[50]');              // nunca Cancelled
    }
  });

  it('returns zeros and null satisfaction when no tickets exist', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model, method, args) => baseMockDispatch(model, method, args));

    const result = await svc.getTicketStats();

    expect(result.createdToday).toBe(0);
    expect(result.closedToday).toBe(0);
    expect(result.openUnassigned).toBe(0);
    expect(result.satisfaction.satisfactionPct).toBeNull();
    expect(result.satisfaction.total).toBe(0);
    expect(result.satisfaction.faces.happy.count).toBe(0);
    expect(result.satisfaction.faces.neutral.count).toBe(0);
    expect(result.satisfaction.faces.unhappy.count).toBe(0);
    expect(result.unassignedOverdue).toEqual([]);
    expect(result.overdueByTechnician).toEqual([]);
    // SLA metrics default to 100% when no records
    expect(result.slaFirstResponse.compliancePct).toBe(100);
    expect(result.slaFirstResponse.onTime).toBe(0);
    expect(result.slaFirstResponse.closedOverdue).toBe(0);
    expect(result.slaFirstResponse.openOverdue).toBe(0);
    expect(result.slaResolution.compliancePct).toBe(100);
  });

  it('categoriza políticas SLA por nombre del stage devuelto por Odoo', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    const capturedSlaStatusDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.sla.status') {
        capturedSlaStatusDomains.push((args as unknown[][])[0]);
        return [];
      }
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    // 3 queries: primera respuesta + resolución (mensuales) + overdue por técnico
    expect(capturedSlaStatusDomains).toHaveLength(3);
    const domainStrs = capturedSlaStatusDomains.map(d => JSON.stringify(d));
    // Primera respuesta usa id=11
    expect(domainStrs.some(s => s.includes('"in",[11]'))).toBe(true);
    // Resolución usa id=22
    expect(domainStrs.some(s => s.includes('"in",[22]'))).toBe(true);
  });

  it('computes slaFirstResponse correctly from helpdesk.sla.status records', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.stage') {
        return [
          { id: 5, name: 'En curso', sequence: 5, fold: false },
          { id: 100, name: 'Hecho', sequence: 20, fold: false },
        ];
      }
      if (model === 'helpdesk.sla') return BASE_SLA_POLICIES;
      if (model === 'helpdesk.sla.status') {
        const domainStr = JSON.stringify((args as unknown[][])[0] ?? []);
        if (domainStr.includes('"in",[11]')) {
          // Primera respuesta: 3 on-time, 1 closed-overdue, 1 open-overdue
          return [
            { deadline: '2026-11-01 10:00:00', reached_datetime: '2026-11-01 09:00:00' }, // on time
            { deadline: '2026-11-02 10:00:00', reached_datetime: '2026-11-02 09:30:00' }, // on time
            { deadline: '2026-11-03 10:00:00', reached_datetime: '2026-11-03 09:00:00' }, // on time
            { deadline: '2026-11-04 10:00:00', reached_datetime: '2026-11-04 11:00:00' }, // closed overdue
            { deadline: '2026-11-05 10:00:00', reached_datetime: false },                  // open overdue
          ];
        }
        return [];
      }
      if (method === 'search_count') return 0;
      return [];
    });

    const result = await svc.getTicketStats();

    expect(result.slaFirstResponse.onTime).toBe(3);
    expect(result.slaFirstResponse.closedOverdue).toBe(1);
    expect(result.slaFirstResponse.compliancePct).toBe(75); // round(3/4 * 100)
    expect(result.slaFirstResponse.openOverdue).toBeGreaterThanOrEqual(1);
  });

  it('computes slaResolution separately from slaFirstResponse', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    rpc.callKw.mockImplementation(async (model, method, args) => {
      const domainStr = JSON.stringify((args as unknown[][])[0] ?? []);
      if (model === 'helpdesk.stage') {
        return [
          { id: 5, name: 'En curso', sequence: 5, fold: false },
          { id: 100, name: 'Hecho', sequence: 20, fold: false },
        ];
      }
      if (model === 'helpdesk.sla') return BASE_SLA_POLICIES;
      if (model === 'helpdesk.sla.status') {
        if (domainStr.includes('"in",[11]')) {
          return [
            { deadline: '2026-11-01 10:00:00', reached_datetime: '2026-11-01 09:00:00' },
            { deadline: '2026-11-02 10:00:00', reached_datetime: '2026-11-02 09:00:00' },
          ];
        }
        if (domainStr.includes('"in",[22]')) {
          return [
            { deadline: '2026-11-10 10:00:00', reached_datetime: '2026-11-09 10:00:00' }, // on time
            { deadline: '2026-11-10 10:00:00', reached_datetime: '2026-11-11 10:00:00' }, // closed overdue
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

    const unassignedQuery = capturedDomains.find(d => {
      const s = JSON.stringify(d);
      return s.includes('"user_id"') && s.includes('false') && s.includes('not in');
    });
    expect(unassignedQuery).toBeDefined();
    const queryStr = JSON.stringify(unassignedQuery);
    expect(queryStr).toContain('100'); // done stage excluded
    expect(queryStr).toContain('200'); // folded stage excluded
  });

  it('returns empty SLA metrics gracefully when no SLA policies are configured', async () => {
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
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue({ ...baseCfg(), supportHelpdeskTeamId: null });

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

  it('cuando supportHelpdeskTeamId está configurado, usa solo ese equipo (no el de mantenimientos)', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue({ ...baseCfg(), supportHelpdeskTeamId: 2 });

    const capturedDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.ticket') capturedDomains.push((args as unknown[][])[0]);
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    const teamDomain = capturedDomains.find(d => JSON.stringify(d).includes('"team_id"'));
    expect(teamDomain).toBeDefined();
    const teamDomainStr = JSON.stringify(teamDomain);
    // Solo debe incluir el equipo de soporte (2)
    expect(teamDomainStr).toContain('"in",[2]');
    // No debe mezclar el equipo de mantenimientos (7)
    expect(teamDomainStr).not.toMatch(/"in",\[7/);
  });

  it('throws ServiceUnavailableException when helpdeskTeamId is null/0', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue({ ...baseCfg(), helpdeskTeamId: 0 as unknown as number, supportHelpdeskTeamId: null });
    rpc.callKw.mockResolvedValue([{ id: 100 }]);

    await expect(svc.getTicketStats()).rejects.toThrow(ServiceUnavailableException);
  });

  it('bucketiza las valoraciones en 3 caritas (feliz/neutral/infeliz)', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.stage') {
        return [
          { id: 5, name: 'En curso', sequence: 5, fold: false },
          { id: 100, name: 'Hecho', sequence: 20, fold: false },
        ];
      }
      if (model === 'helpdesk.sla') return BASE_SLA_POLICIES;
      if (model === 'helpdesk.sla.status') return [];
      if (model === 'rating.rating' && method === 'search_read') return [
        { rating: 5 }, { rating: 5 }, { rating: 4 }, { rating: 3 }, { rating: 1 },
      ];
      if (method === 'formatted_read_group') return [];
      if (method === 'search_count') return 0;
      if (method === 'search_read') return [];
      return 0;
    });

    const result = await svc.getTicketStats();

    expect(result.satisfaction.total).toBe(5);
    expect(result.satisfaction.satisfactionPct).toBe(60); // 3 felices / 5 = 60%
    expect(result.satisfaction.faces.happy.count).toBe(3); // rating 5,5,4
    expect(result.satisfaction.faces.happy.pct).toBe(60);
    expect(result.satisfaction.faces.neutral.count).toBe(1); // rating 3
    expect(result.satisfaction.faces.unhappy.count).toBe(1); // rating 1
  });
  it('splits open overdue tickets per technician by SLA type (first response vs resolution)', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    rpc.callKw.mockImplementation(async (model, method, args) => {
      const domainStr = JSON.stringify((args as unknown[][])[0] ?? []);
      if (model === 'helpdesk.ticket' && method === 'search_read' && domainStr.includes('"sla_deadline"') && domainStr.includes('"!=",false')) {
        return [
          { id: 501, user_id: [1, 'Valen Perez'] },
          { id: 502, user_id: [1, 'Valen Perez'] },
          { id: 503, user_id: [2, 'Enzo Gomez'] },
        ];
      }
      if (model === 'helpdesk.sla.status' && domainStr.includes('"reached_datetime","=",false')) {
        return [
          { ticket_id: [501, 'T1'], sla_id: [11, 'FR'] },   // 1ª respuesta
          { ticket_id: [501, 'T1'], sla_id: [22, 'Res'] },  // misma ticket, también resolución
          { ticket_id: [502, 'T2'], sla_id: [22, 'Res'] },
          { ticket_id: [503, 'T3'], sla_id: [11, 'FR'] },
        ];
      }
      return baseMockDispatch(model, method, args);
    });

    const result = await svc.getTicketStats();

    expect(result.overdueByTechnician).toEqual([
      { userId: 1, name: 'Valen Perez', initials: 'VP', count: 2, firstResponseTickets: [501], resolutionTickets: [501, 502] },
      { userId: 2, name: 'Enzo Gomez', initials: 'EG', count: 1, firstResponseTickets: [503], resolutionTickets: [] },
    ]);
  });

  it('todayRange usa hora de Argentina (UTC-3): start a las 03:00:00 UTC, end al 02:59:59 UTC del día siguiente', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    const capturedDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.ticket' && method === 'search_count') {
        capturedDomains.push((args as unknown[][])[0]);
      }
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    const createdDomain = capturedDomains.find(d => {
      const s = JSON.stringify(d);
      return s.includes('"create_date"') && s.includes('">="') && !s.includes('"stage_id"');
    });
    expect(createdDomain).toBeDefined();
    const s = JSON.stringify(createdDomain);
    expect(s).toMatch(/"create_date",">=","\d{4}-\d{2}-\d{2} 03:00:00"/);
    expect(s).toMatch(/"create_date","<=","\d{4}-\d{2}-\d{2} 02:59:59"/);
  });

  it('closedToday usa close_date con cota superior para no contar tickets cerrados en fechas futuras', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    const capturedDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.ticket' && method === 'search_count') {
        capturedDomains.push((args as unknown[][])[0]);
      }
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    const closedDomain = capturedDomains.find(d => JSON.stringify(d).includes('"close_date"'));
    expect(closedDomain).toBeDefined();
    const s = JSON.stringify(closedDomain);
    expect(s).toContain('"close_date",">="');
    expect(s).toContain('"close_date","<="');
  });

  it('excluye ratings con valor 0.0 (sin calificar) de las métricas de satisfacción', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    const capturedRatingDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'rating.rating') capturedRatingDomains.push((args as unknown[][])[0]);
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    // Se elimina la query del mes anterior: ahora hay una sola query a rating.rating
    expect(capturedRatingDomains).toHaveLength(1);
    for (const domain of capturedRatingDomains) {
      const s = JSON.stringify(domain);
      expect(s).toContain('"rating",">",0');
    }
  });

  it('cuando las políticas SLA apuntan a stages no devueltos por helpdesk.stage, devuelve defaults', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.stage') {
        // Solo stages con IDs distintos a los que referencian BASE_SLA_POLICIES (5, 100)
        return [{ id: 300, name: 'Otro stage', sequence: 50, fold: false }];
      }
      if (model === 'helpdesk.sla') return BASE_SLA_POLICIES; // apuntan a stages 5 y 100 — no en el mapa
      if (method === 'search_count') return 0;
      return [];
    });

    const result = await svc.getTicketStats();

    // classifySlaIds no puede mapear los stages → no consulta sla.status → defaults
    expect(result.slaFirstResponse.onTime + result.slaFirstResponse.closedOverdue).toBe(0);
    expect(result.slaResolution.onTime + result.slaResolution.closedOverdue).toBe(0);
  });

  it('hace exactamente una query a helpdesk.stage por llamada a getTicketStats', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model, method, args) => baseMockDispatch(model, method, args));

    await svc.getTicketStats();

    const stageCalls = rpc.callKw.mock.calls.filter(([model]) => model === 'helpdesk.stage');
    expect(stageCalls).toHaveLength(1);
  });

  it('cuenta creadas y cerradas del mes con rango mensual', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    const capturedDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.ticket' && method === 'search_count') {
        capturedDomains.push((args as unknown[][])[0]);
      }
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    const createdMonth = capturedDomains.find(d => {
      const s = JSON.stringify(d);
      return /"create_date",">=","\d{4}-\d{2}-01 00:00:00"/.test(s) && !s.includes('"stage_id"');
    });
    expect(createdMonth).toBeDefined();

    const closedMonth = capturedDomains.find(d => {
      const s = JSON.stringify(d);
      return /"close_date",">=","\d{4}-\d{2}-01 00:00:00"/.test(s) && s.includes('"stage_id","in",[100]');
    });
    expect(closedMonth).toBeDefined();
  });

  it('openByStage ordena por sequence y suma el total', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.stage') {
        return [
          { id: 5, name: 'En curso', sequence: 5, fold: false },
          { id: 8, name: 'Espera de cliente', sequence: 10, fold: false },
          { id: 100, name: 'Hecho', sequence: 20, fold: false },
          { id: 200, name: 'Cerrado Plegado', sequence: 99, fold: true },
        ];
      }
      if (model === 'helpdesk.ticket' && method === 'formatted_read_group') {
        return [
          { stage_id: [8, 'Espera de cliente'], __count: 11 },
          { stage_id: [5, 'En curso'], __count: 23 },
        ];
      }
      return baseMockDispatch(model, method, args);
    });

    const result = await svc.getTicketStats();

    expect(result.openByStage.total).toBe(34);
    expect(result.openByStage.stages[0]).toEqual({ name: 'En curso', count: 23 });
    expect(result.openByStage.stages[1]).toEqual({ name: 'Espera de cliente', count: 11 });
  });

  it('openByStage agrupa con formatted_read_group (Odoo 20 ya no acepta read_group con lazy)', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.stage') {
        return [{ id: 5, name: 'En curso', sequence: 5, fold: false }];
      }
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    const groupCalls = rpc.callKw.mock.calls.filter(([m, method]) => m === 'helpdesk.ticket' && String(method).includes('read_group'));
    expect(groupCalls).toHaveLength(1);
    const [, method, args, kwargs] = groupCalls[0];
    expect(method).toBe('formatted_read_group');
    expect((args as unknown[])[1]).toEqual(['stage_id']);
    expect((args as unknown[])[2]).toEqual(['__count']);
    expect(kwargs ?? {}).not.toHaveProperty('lazy');
  });

  it('openByStage filtra filas con stage_id false', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.ticket' && method === 'formatted_read_group') {
        return [
          { stage_id: false, __count: 4 },
          { stage_id: [5, 'En curso'], __count: 2 },
        ];
      }
      return baseMockDispatch(model, method, args);
    });

    const result = await svc.getTicketStats();

    expect(result.openByStage.stages).toHaveLength(1);
    expect(result.openByStage.total).toBe(2);
  });

  it('excluye registros de helpdesk.sla.status de tickets archivados en las métricas mensuales', async () => {
    cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());

    const capturedSlaStatusDomains: unknown[][] = [];
    rpc.callKw.mockImplementation(async (model, method, args) => {
      if (model === 'helpdesk.sla.status' && method === 'search_read') {
        capturedSlaStatusDomains.push((args as unknown[][])[0]);
      }
      return baseMockDispatch(model, method, args);
    });

    await svc.getTicketStats();

    // Ambos queries mensuales de sla.status deben filtrar ticket_id.active = true
    const monthlyDomains = capturedSlaStatusDomains.filter(d =>
      JSON.stringify(d).includes('"ticket_id.create_date"'),
    );
    expect(monthlyDomains.length).toBeGreaterThanOrEqual(1);
    for (const domain of monthlyDomains) {
      const domainStr = JSON.stringify(domain);
      expect(domainStr).toContain('"ticket_id.active"');
      expect(domainStr).toContain('true');
    }
  });

  describe('resolveTicketScope', () => {
    it('devuelve equipos, etapas excluidas y SLA clasificadas', async () => {
      cfgSvc.getOdooConfigDecrypted.mockResolvedValue(baseCfg());
      rpc.callKw.mockImplementation(async (model, method, args) => baseMockDispatch(model, method, args));

      const scope = await svc.resolveTicketScope();

      expect(scope.teamIds).toEqual([7]);
      expect(scope.doneStageIds).toEqual([100]);
      expect([...scope.excludedFromOpen].sort((a, b) => a - b)).toEqual([100, 200]);
      expect(scope.firstResponseSlaIds).toEqual([11]);
      expect(scope.resolutionSlaIds).toEqual([22]);
    });

    it('usa el equipo de Soporte y su etapa hecho si está configurado', async () => {
      cfgSvc.getOdooConfigDecrypted.mockResolvedValue({ ...baseCfg(), supportHelpdeskTeamId: 9 });
      rpc.callKw.mockImplementation(async (model, method, args) => {
        if (model === 'helpdesk.stage') {
          return [
            { id: 5, name: 'En curso', sequence: 5, fold: false },
            { id: 101, name: 'Solved', sequence: 20, fold: false },
          ];
        }
        return baseMockDispatch(model, method, args);
      });

      const scope = await svc.resolveTicketScope();

      expect(scope.teamIds).toEqual([9]);
      expect(scope.doneStageIds).toEqual([101]);
    });

    it('lanza ServiceUnavailableException sin equipo configurado', async () => {
      cfgSvc.getOdooConfigDecrypted.mockResolvedValue({ ...baseCfg(), helpdeskTeamId: 0 });
      await expect(svc.resolveTicketScope()).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('resolveTicketScopeFor', () => {
    it('usa los equipos recibidos y excluye las etapas hecho de todos los nombres', async () => {
      rpc.callKw.mockImplementation(async (model) => {
        if (model === 'helpdesk.stage') {
          return [
            { id: 10, name: 'Solved', sequence: 30, fold: false },
            { id: 11, name: 'Hecho', sequence: 30, fold: false },
            { id: 12, name: 'Nuevo', sequence: 1, fold: false },
          ];
        }
        return [];
      });

      const scope = await svc.resolveTicketScopeFor([1, 2, 3], ['Solved', 'Hecho']);

      const stageCall = rpc.callKw.mock.calls.find(([model]) => model === 'helpdesk.stage');
      expect(stageCall?.[2]).toEqual([[['team_ids', 'in', [1, 2, 3]]]]);
      expect(scope.teamIds).toEqual([1, 2, 3]);
      expect(scope.doneStageIds).toEqual([10, 11]);
      expect(scope.excludedFromOpen).toEqual(expect.arrayContaining([10, 11]));
      expect(scope.excludedFromOpen).not.toContain(12);
      expect(cfgSvc.getOdooConfigDecrypted).not.toHaveBeenCalled();
    });
  });
});
