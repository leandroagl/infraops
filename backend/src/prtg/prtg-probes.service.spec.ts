import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrtgProbesService } from './prtg-probes.service';
import { PrtgProbeClient } from './entities/prtg-probe-client.entity';
import { PrtgApiService } from '../integrations/prtg/prtg-api.service';

describe('PrtgProbesService', () => {
  let service: PrtgProbesService;
  const api = { getProbes: jest.fn() };
  let repo: { find: jest.Mock; findOne: jest.Mock; save: jest.Mock; delete: jest.Mock; create: jest.Mock };

  beforeEach(async () => {
    repo = {
      find: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn((e) => Promise.resolve(e)),
      delete: jest.fn(),
      create: jest.fn((e) => e),
    };
    const module = await Test.createTestingModule({
      providers: [
        PrtgProbesService,
        { provide: getRepositoryToken(PrtgProbeClient), useValue: repo },
        { provide: PrtgApiService, useValue: api },
      ],
    }).compile();
    service = module.get(PrtgProbesService);
  });

  it('getAvailableProbes joins live probes with their mapped client', async () => {
    api.getProbes.mockResolvedValue([
      { objid: 1, name: 'A', connected: true },
      { objid: 2, name: 'B', connected: false },
    ]);
    repo.find.mockResolvedValue([{ probeObjid: 2, clientId: 'c9' }]);
    expect(await service.getAvailableProbes()).toEqual([
      { objid: 1, name: 'A', connected: true, clientId: null },
      { objid: 2, name: 'B', connected: false, clientId: 'c9' },
    ]);
  });

  it('create rejects a probe that is already mapped', async () => {
    repo.findOne.mockResolvedValue({ id: 'x', probeObjid: 10 });
    await expect(service.create({ probeObjid: 10, probeName: 'P', clientId: 'c1' })).rejects.toBeInstanceOf(ConflictException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('create saves a new mapping with auto ticket off', async () => {
    repo.findOne.mockResolvedValue(null);
    const r = await service.create({ probeObjid: 10, probeName: 'P', clientId: 'c1' });
    expect(r).toMatchObject({ probeObjid: 10, probeName: 'P', clientId: 'c1', autoTicket: false });
  });

  it('update enabling autoTicket sets autoTicketSince', async () => {
    repo.findOne.mockResolvedValue({ id: 'a', autoTicket: false, autoTicketSince: null });
    const r = await service.update('a', { autoTicket: true });
    expect(r.autoTicket).toBe(true);
    expect(r.autoTicketSince).toBeInstanceOf(Date);
  });

  it('update disabling autoTicket keeps autoTicketSince', async () => {
    const since = new Date('2026-01-01');
    repo.findOne.mockResolvedValue({ id: 'a', autoTicket: true, autoTicketSince: since });
    const r = await service.update('a', { autoTicket: false });
    expect(r.autoTicket).toBe(false);
    expect(r.autoTicketSince).toBe(since);
  });

  it('update already enabled autoTicket does not reset autoTicketSince', async () => {
    const since = new Date('2026-01-01');
    repo.findOne.mockResolvedValue({ id: 'a', autoTicket: true, autoTicketSince: since });
    const r = await service.update('a', { autoTicket: true });
    expect(r.autoTicketSince).toBe(since);
  });

  it('update changes clientId', async () => {
    repo.findOne.mockResolvedValue({ id: 'a', clientId: 'c1' });
    const r = await service.update('a', { clientId: 'c2' });
    expect(r.clientId).toBe('c2');
  });

  it('update changing clientId with autoTicket on resets autoTicketSince (no backlog of the new client)', async () => {
    const since = new Date('2026-01-01');
    repo.findOne.mockResolvedValue({ id: 'a', clientId: 'c1', autoTicket: true, autoTicketSince: since });
    const r = await service.update('a', { clientId: 'c2' });
    expect(r.autoTicketSince).toBeInstanceOf(Date);
    expect(r.autoTicketSince).not.toBe(since);
    expect(r.autoTicketSince!.getTime()).toBeGreaterThan(since.getTime());
  });

  it('update changing clientId with autoTicket off keeps autoTicketSince', async () => {
    const since = new Date('2026-01-01');
    repo.findOne.mockResolvedValue({ id: 'a', clientId: 'c1', autoTicket: false, autoTicketSince: since });
    const r = await service.update('a', { clientId: 'c2' });
    expect(r.autoTicketSince).toBe(since);
  });

  it('update with the same clientId does not reset autoTicketSince', async () => {
    const since = new Date('2026-01-01');
    repo.findOne.mockResolvedValue({ id: 'a', clientId: 'c1', autoTicket: true, autoTicketSince: since });
    const r = await service.update('a', { clientId: 'c1' });
    expect(r.autoTicketSince).toBe(since);
  });

  it('update throws NotFound when missing', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.update('zz', {})).rejects.toBeInstanceOf(NotFoundException);
  });

  it('remove throws NotFound when missing and deletes otherwise', async () => {
    repo.findOne.mockResolvedValueOnce(null);
    await expect(service.remove('zz')).rejects.toBeInstanceOf(NotFoundException);
    repo.findOne.mockResolvedValueOnce({ id: 'a' });
    await service.remove('a');
    expect(repo.delete).toHaveBeenCalledWith('a');
  });

  it('clientByProbe maps probe objid to client info', async () => {
    const since = new Date();
    repo.find.mockResolvedValue([{ probeObjid: 10, clientId: 'c1', autoTicket: true, autoTicketSince: since }]);
    const m = await service.clientByProbe();
    expect(m.get(10)).toEqual({ clientId: 'c1', autoTicket: true, autoTicketSince: since });
  });
});
