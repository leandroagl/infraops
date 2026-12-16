import { Test } from '@nestjs/testing';
import { Response } from 'express';
import { UserRole } from '../users/user-role.enum';
import { TicketLogQueryService } from './ticket-log-query.service';
import { TicketLogController } from './ticket-log.controller';

describe('TicketLogController', () => {
  let controller: TicketLogController;
  let query: { list: jest.Mock; openers: jest.Mock; exportCsv: jest.Mock };

  beforeEach(async () => {
    query = { list: jest.fn(), openers: jest.fn(), exportCsv: jest.fn() };
    const module = await Test.createTestingModule({
      controllers: [TicketLogController],
      providers: [{ provide: TicketLogQueryService, useValue: query }],
    }).compile();
    controller = module.get(TicketLogController);
  });

  afterEach(() => jest.useRealTimers());

  it('lo ven ADMIN, TL y COORDINATOR (no técnicos ni DISPLAY)', () => {
    expect(Reflect.getMetadata('roles', TicketLogController)).toEqual([
      UserRole.ADMIN, UserRole.TL, UserRole.COORDINATOR,
    ]);
  });

  it('list delega en el servicio', async () => {
    query.list.mockResolvedValue({ items: [], total: 0 });

    await controller.list({ source: 'BACKUP', page: 1, limit: 50 });

    expect(query.list).toHaveBeenCalledWith({ source: 'BACKUP', page: 1, limit: 50 });
  });

  it('openers delega en el servicio', async () => {
    query.openers.mockResolvedValue([{ id: 'u-1', name: 'Valen' }]);

    await expect(controller.openers()).resolves.toEqual([{ id: 'u-1', name: 'Valen' }]);
  });

  it('export.csv responde con content-type y nombre de archivo con fecha', async () => {
    query.exportCsv.mockResolvedValue('fecha\n');
    const res = { setHeader: jest.fn(), send: jest.fn() } as unknown as Response;
    jest.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z') });

    await controller.exportCsv({}, res);

    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition', 'attachment; filename="tickets-odoo-2026-12-16.csv"',
    );
    expect(res.send).toHaveBeenCalledWith('fecha\n');
  });
});
