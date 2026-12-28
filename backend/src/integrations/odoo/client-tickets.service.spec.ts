import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Client } from '../../clients/client.entity';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { ClientTicketsService } from './client-tickets.service';
import { OdooSystemRpcService } from './odoo-system-rpc.service';

const NOW = new Date('2026-12-27T15:00:00Z');
const OPEN_DOMAIN = [['commercial_partner_id', '=', 50], ['stage_id.fold', '=', false]];
const CLOSED_DOMAIN = [
  ['commercial_partner_id', '=', 50], ['stage_id.fold', '=', true],
  ['stage_id.name', 'not in', ['No realizadas', 'Cancelled']], ['close_date', '>=', '2026-12-01 03:00:00'],
];

const row = (o: Record<string, unknown> = {}) => ({
  id: 1, name: 'No imprime', user_id: [9, 'Valen'], stage_id: [2, 'In Progress'], team_id: [2, 'Soporte técnico'],
  create_date: '2026-12-20 10:00:00', close_date: false, sla_deadline: false, total_hours_spent: 0, ...o,
});

describe('ClientTicketsService', () => {
  let svc: ClientTicketsService;
  let callKw: jest.Mock;
  let findOne: jest.Mock;
  let open: unknown[];
  let closed: unknown[];

  beforeEach(() => {
    open = [];
    closed = [];
    callKw = jest.fn((_model: string, method: string, args: unknown[][]) => {
      if (method === 'search_count') return Promise.resolve(130);
      const isOpen = JSON.stringify(args[0]) === JSON.stringify(OPEN_DOMAIN);
      return Promise.resolve(isOpen ? open : closed);
    });
    findOne = jest.fn().mockResolvedValue({ id: 'c1', odooPartnerId: 50 });
    svc = new ClientTicketsService(
      { findOne } as unknown as Repository<Client>,
      { callKw } as unknown as OdooSystemRpcService,
      { getOdooConfigDecrypted: jest.fn().mockResolvedValue({ supportHelpdeskTeamId: 2, stageNotDoneName: 'No realizadas' }) } as unknown as IntegrationConfigService,
    );
  });

  it('busca por empresa (incluye contactos) en todos los equipos', async () => {
    const result = await svc.getClientTickets('c1', NOW);
    const calls = callKw.mock.calls;
    expect(calls).toContainEqual(['helpdesk.ticket', 'search_read', [OPEN_DOMAIN], expect.any(Object)]);
    expect(calls).toContainEqual(['helpdesk.ticket', 'search_read', [CLOSED_DOMAIN],
      expect.objectContaining({ limit: 100, order: 'close_date desc' })]);
    expect(calls).toContainEqual(['helpdesk.ticket', 'search_count', [CLOSED_DOMAIN], {}]);
    expect(result.linked).toBe(true);
    expect(result.closedTotal).toBe(130);
  });

  it('cerrados: desde el 1° del mes en hora argentina, aunque en UTC ya sea otro mes', async () => {
    await svc.getClientTickets('c1', new Date('2027-01-01T01:00:00Z')); // 31/12 22:00 en Argentina
    expect(callKw).toHaveBeenCalledWith('helpdesk.ticket', 'search_count', [CLOSED_DOMAIN], {});
  });

  it('mapea el ticket: equipo solo si no es Soporte, fechas ISO y horas', async () => {
    open = [row(), row({ id: 2, team_id: [4, 'Laboratorio'] })];
    closed = [row({ id: 3, close_date: '2026-12-22 12:00:00', total_hours_spent: 1.5, sla_deadline: '2026-12-21 10:00:00' })];
    const result = await svc.getClientTickets('c1', NOW);
    expect(result.open[0]).toEqual({
      id: 1, name: 'No imprime', assignee: 'Valen', stage: 'In Progress', team: null,
      createdAt: '2026-12-20T10:00:00.000Z', closedAt: null, slaOverdue: false, hoursSpent: 0,
    });
    expect(result.open[1].team).toBe('Laboratorio');
    expect(result.closed[0]).toMatchObject({ closedAt: '2026-12-22T12:00:00.000Z', hoursSpent: 1.5, slaOverdue: false });
  });

  it('sin técnico → assignee null; vencido solo si el SLA ya pasó', async () => {
    open = [
      row({ id: 1, user_id: false }),
      row({ id: 2, sla_deadline: '2026-12-27 14:59:00' }),
      row({ id: 3, sla_deadline: '2026-12-27 15:01:00' }),
    ];
    const byId = new Map((await svc.getClientTickets('c1', NOW)).open.map(t => [t.id, t]));
    expect(byId.get(1)).toMatchObject({ assignee: null, slaOverdue: false });
    expect(byId.get(2)?.slaOverdue).toBe(true);
    expect(byId.get(3)?.slaOverdue).toBe(false);
  });

  it('ordena los abiertos: vencidos primero, después el más viejo', async () => {
    open = [
      row({ id: 1, create_date: '2026-12-20 10:00:00' }),
      row({ id: 2, create_date: '2026-12-10 10:00:00' }),
      row({ id: 3, create_date: '2026-12-25 10:00:00', sla_deadline: '2026-12-26 10:00:00' }),
    ];
    expect((await svc.getClientTickets('c1', NOW)).open.map(t => t.id)).toEqual([3, 2, 1]);
  });

  it('cliente sin vincular a Odoo: no consulta y lo informa', async () => {
    findOne.mockResolvedValue({ id: 'c1', odooPartnerId: null });
    expect(await svc.getClientTickets('c1', NOW)).toEqual({ linked: false, open: [], closed: [], closedTotal: 0 });
    expect(callKw).not.toHaveBeenCalled();
  });

  it('cliente inexistente → 404', async () => {
    findOne.mockResolvedValue(null);
    await expect(svc.getClientTickets('x', NOW)).rejects.toThrow(NotFoundException);
  });

  it('error de Odoo se propaga: nunca devuelve listas vacías', async () => {
    callKw.mockRejectedValue(new ServiceUnavailableException('Odoo'));
    await expect(svc.getClientTickets('c1', NOW)).rejects.toThrow(ServiceUnavailableException);
  });
});
