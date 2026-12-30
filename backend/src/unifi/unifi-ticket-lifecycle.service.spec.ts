import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UnifiTicket } from './entities/unifi-ticket.entity';
import { UnifiTicketLifecycleService } from './unifi-ticket-lifecycle.service';
import { OdooService } from '../integrations/odoo/odoo.service';

const NOW = new Date('2026-12-23T13:10:00Z'); // 10:10 ART

function row(over: Partial<UnifiTicket>): UnifiTicket {
  return {
    id: 'r1', alertId: 'a1', siteId: 's1', clientId: 'c1', odooTicketId: 10, createdAt: new Date('2026-12-23T12:00:00Z'),
    closedAt: null, recoveredAt: null, label: 'Dispositivo offline · Sede · AP1', ...over,
  };
}

describe('UnifiTicketLifecycleService', () => {
  let service: UnifiTicketLifecycleService;
  let repo: { find: jest.Mock; update: jest.Mock; delete: jest.Mock };
  let odoo: { getClosedTicketIds: jest.Mock; postSystemNote: jest.Mock };

  beforeEach(async () => {
    repo = { find: jest.fn().mockResolvedValue([]), update: jest.fn(), delete: jest.fn() };
    odoo = { getClosedTicketIds: jest.fn().mockResolvedValue([]), postSystemNote: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [
        UnifiTicketLifecycleService,
        { provide: getRepositoryToken(UnifiTicket), useValue: repo },
        { provide: OdooService, useValue: odoo },
      ],
    }).compile();
    service = module.get(UnifiTicketLifecycleService);
  });

  it('marca cerradas las filas cuyo ticket Odoo da por cerrado', async () => {
    repo.find.mockResolvedValue([row({ id: 'r1', odooTicketId: 10 }), row({ id: 'r2', alertId: 'a2', odooTicketId: 11 })]);
    odoo.getClosedTicketIds.mockResolvedValue([10]);
    await service.sync([{ alertId: 'a1', ongoing: true, title: 'x' }, { alertId: 'a2', ongoing: true, title: 'y' }], NOW);
    expect(odoo.getClosedTicketIds).toHaveBeenCalledWith([10, 11]);
    expect(repo.update).toHaveBeenCalledWith(['r1'], { closedAt: NOW });
  });

  it('si Odoo no responde no marca nada como cerrado y sigue con las notas', async () => {
    repo.find.mockResolvedValue([row({ id: 'r1' })]);
    odoo.getClosedTicketIds.mockRejectedValue(new Error('odoo down'));
    await service.sync([], NOW);
    expect(repo.update).not.toHaveBeenCalledWith(['r1'], { closedAt: NOW });
    expect(odoo.postSystemNote).toHaveBeenCalledWith(10, 'Recuperado 10:10 — Dispositivo offline · Sede · AP1');
  });

  it('alerta que ya no está o dejó de estar en curso: una nota de recuperado por ticket y recoveredAt', async () => {
    repo.find.mockResolvedValue([
      row({ id: 'r1', alertId: 'a1', label: 'AP1' }),
      row({ id: 'r2', alertId: 'a2', label: 'WAN caída' }),
      row({ id: 'r3', alertId: 'a3', label: 'AP3' }),
    ]);
    await service.sync([{ alertId: 'a2', ongoing: false, title: 'WAN caída' }, { alertId: 'a3', ongoing: true, title: 'AP3' }], NOW);
    expect(odoo.postSystemNote).toHaveBeenCalledTimes(1);
    expect(odoo.postSystemNote).toHaveBeenCalledWith(10, 'Recuperado 10:10 — AP1\nRecuperado 10:10 — WAN caída');
    expect(repo.update).toHaveBeenCalledWith(['r1', 'r2'], { recoveredAt: NOW });
  });

  it('no repite la nota de recuperado', async () => {
    repo.find.mockResolvedValue([row({ recoveredAt: new Date('2026-12-23T12:30:00Z') })]);
    await service.sync([], NOW);
    expect(odoo.postSystemNote).not.toHaveBeenCalled();
  });

  it('recuperada que vuelve a estar en curso: nota "Volvió a caer" y recoveredAt en null', async () => {
    repo.find.mockResolvedValue([row({ id: 'r1', recoveredAt: new Date('2026-12-23T12:30:00Z'), label: 'AP1' })]);
    await service.sync([{ alertId: 'a1', ongoing: true, title: 'Dispositivo offline' }], NOW);
    expect(odoo.postSystemNote).toHaveBeenCalledWith(10, 'Volvió a caer 10:10 — AP1');
    expect(repo.update).toHaveBeenCalledWith(['r1'], { recoveredAt: null });
  });

  it('un ticket cerrado no recibe notas', async () => {
    repo.find.mockResolvedValue([row({ id: 'r1', closedAt: new Date('2026-12-23T12:40:00Z') })]);
    await service.sync([{ alertId: 'a1', ongoing: false, title: 'x' }], NOW);
    expect(odoo.postSystemNote).not.toHaveBeenCalled();
  });

  it('cerrado recién en esta corrida tampoco recibe notas', async () => {
    repo.find.mockResolvedValue([row({ id: 'r1' })]);
    odoo.getClosedTicketIds.mockResolvedValue([10]);
    await service.sync([], NOW);
    expect(odoo.postSystemNote).not.toHaveBeenCalled();
  });

  it('borra las filas cerradas cuya alerta ya no está y conserva las cerradas aún activas', async () => {
    repo.find.mockResolvedValue([
      row({ id: 'r1', alertId: 'a1', closedAt: new Date('2026-12-23T12:40:00Z') }),
      row({ id: 'r2', alertId: 'a2', closedAt: new Date('2026-12-23T12:40:00Z') }),
    ]);
    await service.sync([{ alertId: 'a2', ongoing: true, title: 'x' }], NOW);
    expect(repo.delete).toHaveBeenCalledWith(['r1']);
  });

  it('si falla la nota de un ticket no marca sus filas (se reintenta la próxima corrida); las de otro ticket sí', async () => {
    repo.find.mockResolvedValue([row({ id: 'r1', odooTicketId: 10 }), row({ id: 'r2', alertId: 'a2', odooTicketId: 11 })]);
    odoo.postSystemNote.mockImplementation(async (ticketId: number) => { if (ticketId === 10) throw new Error('odoo down'); });
    await service.sync([], NOW);
    expect(repo.update).toHaveBeenCalledWith(['r2'], { recoveredAt: NOW });
    expect(repo.update).not.toHaveBeenCalledWith(expect.arrayContaining(['r1']), { recoveredAt: NOW });
  });

  it('filas de hosts que no se pudieron leer: sin notas ni borrado', async () => {
    repo.find.mockResolvedValue([
      row({ id: 'r1', alertId: 'host-X:DEV1:offline' }),
      row({ id: 'r2', alertId: 'host-X:DEV2:offline', closedAt: new Date('2026-12-23T12:40:00Z') }),
    ]);
    await service.sync([], NOW, ['host-X']);
    expect(odoo.postSystemNote).not.toHaveBeenCalled();
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('filas previas al cambio (sin etiqueta) no reciben notas de recuperado', async () => {
    repo.find.mockResolvedValue([row({ id: 'r1', label: null })]);
    await service.sync([], NOW);
    expect(odoo.postSystemNote).not.toHaveBeenCalled();
  });
});
