import { Test } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DashboardService } from './dashboard.service';
import { OdooDashboardService, OdooTicketStats } from '../integrations/odoo/odoo-dashboard.service';
import { OdooService } from '../integrations/odoo/odoo.service';
import { Client } from '../clients/client.entity';

const mockSlaMetric = { compliancePct: 92, onTime: 46, closedOverdue: 4, openOverdue: 3 };

const mockTicketStats: OdooTicketStats = {
  createdToday: 5,
  closedToday: 3,
  openUnassigned: 2,
  slaFirstResponse: mockSlaMetric,
  slaResolution: { compliancePct: 85, onTime: 34, closedOverdue: 6, openOverdue: 2 },
  satisfaction: {
    avg: 4.2, total: 38,
    distribution: [
      { stars: 5, count: 24, pct: 63 }, { stars: 4, count: 9, pct: 24 },
      { stars: 3, count: 3, pct: 8 },   { stars: 2, count: 1, pct: 3 },
      { stars: 1, count: 1, pct: 3 },
    ],
    prevMonthAvg: 3.9,
  },
  unassignedOverdue: [{ odooId: 100, name: 'Ticket X', clientName: 'Cliente A', hoursOverdue: 5 }],
  overdueByTechnician: [{ userId: 1, name: 'Valen', initials: 'V', count: 4, firstResponseTickets: [501, 502], resolutionTickets: [501, 503, 504] }],
};

const mockHours = [
  { clientId: 'c1', contracted: 40, delivered: 34, available: 6 },
  { clientId: 'c2', contracted: 30, delivered: 18, available: 12 },
  { clientId: 'c3', contracted: 48, delivered: 22, available: 26 },
];

describe('DashboardService', () => {
  let svc: DashboardService;
  let odooDashSvc: jest.Mocked<OdooDashboardService>;
  let odooSvc: jest.Mocked<OdooService>;
  let clientRepo: { findBy: jest.Mock };

  beforeEach(async () => {
    odooDashSvc = { getTicketStats: jest.fn().mockResolvedValue(mockTicketStats) } as unknown as jest.Mocked<OdooDashboardService>;
    odooSvc = { getClientSubscriptionHours: jest.fn().mockResolvedValue(mockHours) } as unknown as jest.Mocked<OdooService>;
    clientRepo = {
      findBy: jest.fn().mockResolvedValue([
        { id: 'c1', name: 'Cliente Alpha' },
        { id: 'c2', name: 'Distribuidora Beta' },
        { id: 'c3', name: 'Logística Gamma' },
      ]),
    };

    const module = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: OdooDashboardService, useValue: odooDashSvc },
        { provide: OdooService, useValue: odooSvc },
        { provide: getRepositoryToken(Client), useValue: clientRepo },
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

  it('topClients is sorted by consumed desc and has max 5 entries', async () => {
    const result = await svc.getStats();
    expect(result.hours.topClients.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < result.hours.topClients.length; i++) {
      expect(result.hours.topClients[i - 1].consumed).toBeGreaterThanOrEqual(result.hours.topClients[i].consumed);
    }
    expect(result.hours.topClients[0].consumed).toBe(34);
  });

  it('topClients includes client names from repository', async () => {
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
      { clientId: 'cx', contracted: 0, delivered: 50, available: 0 }, // sin contrato, no cuenta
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
    expect(result.kpi.closedToday).toBe(3);
    expect(result.kpi.unassigned).toBe(2);
    expect(result.kpi.slaResolutionPct).toBe(85);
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
