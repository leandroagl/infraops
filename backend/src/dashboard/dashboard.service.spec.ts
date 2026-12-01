import { Test } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { OdooDashboardService, OdooTicketStats } from '../integrations/odoo/odoo-dashboard.service';
import { OdooService } from '../integrations/odoo/odoo.service';

const mockSlaMetric = { compliancePct: 92, onTime: 46, closedOverdue: 4, openOverdue: 3 };

const mockTicketStats: OdooTicketStats = {
  createdToday: 5,
  createdThisMonth: 214,
  closedToday: 3,
  closedThisMonth: 198,
  openUnassigned: 2,
  slaFirstResponse: mockSlaMetric,
  slaResolution: { compliancePct: 85, onTime: 34, closedOverdue: 6, openOverdue: 2 },
  satisfaction: {
    satisfactionPct: 79, total: 38,
    faces: {
      happy: { count: 30, pct: 79 },
      neutral: { count: 5, pct: 13 },
      unhappy: { count: 3, pct: 8 },
    },
  },
  openByStage: {
    total: 47,
    stages: [{ name: 'En curso', count: 23 }, { name: 'Espera de cliente', count: 11 }],
  },
  unassignedOverdue: [{ odooId: 100, name: 'Ticket X', clientName: 'Cliente A', hoursOverdue: 5 }],
  overdueByTechnician: [{ userId: 1, name: 'Valen', initials: 'V', count: 4, firstResponseTickets: [501, 502], resolutionTickets: [501, 503, 504] }],
};

const mockHours = [
  { clientId: 'c1', clientName: 'Cliente Alpha',    contracted: 40, delivered: 34, available: 6 },
  { clientId: 'c2', clientName: 'Distribuidora Beta', contracted: 30, delivered: 18, available: 12 },
  { clientId: 'c3', clientName: 'Logística Gamma',  contracted: 48, delivered: 22, available: 26 },
];

describe('DashboardService', () => {
  let svc: DashboardService;
  let odooDashSvc: jest.Mocked<OdooDashboardService>;
  let odooSvc: jest.Mocked<OdooService>;

  beforeEach(async () => {
    odooDashSvc = { getTicketStats: jest.fn().mockResolvedValue(mockTicketStats) } as unknown as jest.Mocked<OdooDashboardService>;
    odooSvc = { getClientSubscriptionHours: jest.fn().mockResolvedValue(mockHours) } as unknown as jest.Mocked<OdooService>;

    const module = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: OdooDashboardService, useValue: odooDashSvc },
        { provide: OdooService, useValue: odooSvc },
      ],
    }).compile();

    svc = module.get(DashboardService);
  });

  it('hours.consumed equals sum of all delivered values', async () => {
    const result = await svc.getStats();
    expect(result.hours.consumed).toBe(34 + 18 + 22); // 74
  });

  it('hours.contracted equals sum of all contracted values', async () => {
    const result = await svc.getStats();
    expect(result.hours.contracted).toBe(40 + 30 + 48); // 118
  });

  it('topClients incluye TODOS los clientes con contrato, sin límite, ordenados por % de consumo desc', async () => {
    const result = await svc.getStats();
    // sin recortar: los 3 clientes con contrato
    expect(result.hours.topClients.length).toBe(3);
    // % consumo: c1=34/40=85%, c2=18/30=60%, c3=22/48=46% → ese orden
    expect(result.hours.topClients.map(c => c.name)).toEqual([
      'Cliente Alpha', 'Distribuidora Beta', 'Logística Gamma',
    ]);
  });

  it('topClients includes client names from subscription hours data', async () => {
    const result = await svc.getStats();
    const names = result.hours.topClients.map(c => c.name);
    expect(names).toContain('Cliente Alpha');
  });

  it('refreshedAt is a non-empty ISO string', async () => {
    const result = await svc.getStats();
    expect(result.refreshedAt).toBeTruthy();
    expect(new Date(result.refreshedAt).toISOString()).toBe(result.refreshedAt);
  });

  it('excludes clients with contracted=0 from hours totals and topClients', async () => {
    const hoursWithZero = [
      ...mockHours,
      { clientId: 'cx', clientName: 'Sin Contrato', contracted: 0, delivered: 50, available: 0 }, // sin contrato, no cuenta
    ];
    odooSvc.getClientSubscriptionHours.mockResolvedValue(hoursWithZero);

    const result = await svc.getStats();

    // consumed y contracted deben ignorar clientId='cx'
    expect(result.hours.consumed).toBe(34 + 18 + 22);
    expect(result.hours.contracted).toBe(40 + 30 + 48);
    // topClients no debe incluir al cliente sin contrato
    expect(result.hours.topClients.every(c => c.clientId !== 'cx')).toBe(true);
  });

  it('propagates ServiceUnavailableException when Odoo is unavailable', async () => {
    odooDashSvc.getTicketStats.mockRejectedValue(new ServiceUnavailableException('Odoo down'));
    await expect(svc.getStats()).rejects.toThrow(ServiceUnavailableException);
  });

  it('maps kpi fields from ticket stats', async () => {
    const result = await svc.getStats();
    expect(result.kpi.createdToday).toBe(5);
    expect(result.kpi.createdThisMonth).toBe(214);
    expect(result.kpi.closedToday).toBe(3);
    expect(result.kpi.closedThisMonth).toBe(198);
    expect(result.kpi.unassigned).toBe(2);
    expect(result.kpi.slaResolutionPct).toBe(85);
  });

  it('passes openByStage through from ticket stats', async () => {
    const result = await svc.getStats();
    expect(result.openByStage.total).toBe(47);
    expect(result.openByStage.stages[0]).toEqual({ name: 'En curso', count: 23 });
  });

  it('maps satisfaction as 3-caritas shape', async () => {
    const result = await svc.getStats();
    expect(result.satisfaction.satisfactionPct).toBe(79);
    expect(result.satisfaction.faces.unhappy.count).toBe(3);
  });

  it('maps slaFirstResponse and slaResolution from ticket stats', async () => {
    const result = await svc.getStats();
    expect(result.slaFirstResponse.compliancePct).toBe(92);
    expect(result.slaFirstResponse.onTime).toBe(46);
    expect(result.slaResolution.compliancePct).toBe(85);
    expect(result.slaResolution.closedOverdue).toBe(6);
  });

  it('maps overdueByTechnician with ticket ids split by SLA type', async () => {
    const result = await svc.getStats();
    expect(result.overdueByTechnician[0].firstResponseTickets).toEqual([501, 502]);
    expect(result.overdueByTechnician[0].resolutionTickets).toEqual([501, 503, 504]);
  });
});
