import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { OdooTicketLog } from './odoo-ticket-log.entity';
import { TicketLogEntry, TicketLogService } from './ticket-log.service';

const flushPromises = (): Promise<void> => new Promise((r) => setImmediate(r));

describe('TicketLogService', () => {
  let service: TicketLogService;
  let repo: { insert: jest.Mock };

  const entry: TicketLogEntry = {
    odooTicketId: 4530,
    source: 'TASK',
    trigger: 'MANUAL',
    userId: 'user-1',
    clientId: 'client-1',
    title: 'Mantenimiento de servidores',
    sourceRef: 'task-1',
  };

  beforeEach(async () => {
    repo = { insert: jest.fn().mockResolvedValue({}) };
    const module = await Test.createTestingModule({
      providers: [TicketLogService, { provide: getRepositoryToken(OdooTicketLog), useValue: repo }],
    }).compile();
    service = module.get(TicketLogService);
  });

  it('record inserta el ticket con origen, apertura, usuario, cliente, título y referencia', async () => {
    service.record(entry);
    await flushPromises();

    expect(repo.insert).toHaveBeenCalledWith({
      odooTicketId: 4530,
      source: 'TASK',
      trigger: 'MANUAL',
      userId: 'user-1',
      clientId: 'client-1',
      title: 'Mantenimiento de servidores',
      sourceRef: 'task-1',
    });
  });

  it('record de un ticket automático guarda userId null', async () => {
    service.record({ ...entry, source: 'BACKUP', trigger: 'AUTO', userId: undefined, sourceRef: 'BACKUP:c1:job' });
    await flushPromises();

    expect(repo.insert).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'AUTO', userId: null }));
  });

  it('record guarda título y referencia null si no vienen', async () => {
    service.record({ odooTicketId: 1, source: 'CYCLE', trigger: 'MANUAL', userId: 'u', clientId: 'c' });
    await flushPromises();

    expect(repo.insert).toHaveBeenCalledWith(expect.objectContaining({ title: null, sourceRef: null }));
  });

  it('record no propaga si el insert falla (el ticket ya existe en Odoo) y lo deja en el log', async () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    repo.insert.mockRejectedValue(new Error('db down'));

    expect(() => service.record(entry)).not.toThrow();
    await flushPromises();

    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('4530'));
    errorSpy.mockRestore();
  });

  it('record devuelve void (no hay que esperarlo)', () => {
    expect(service.record(entry)).toBeUndefined();
  });
});
