import { Repository } from 'typeorm';
import { OdooSystemRpcService } from '../integrations/odoo/odoo-system-rpc.service';
import { SlaDigestSettings } from './sla-digest-settings.entity';
import { SlaDigestSettingsService } from './sla-digest-settings.service';

const row = (over: Partial<SlaDigestSettings> = {}): SlaDigestSettings => ({
  id: 1,
  enabled: true,
  sendTime: '09:00',
  weekdays: [1, 2, 3, 4, 5],
  teamIds: [],
  teamsInitialized: false,
  lastSentOn: null,
  updatedAt: new Date(),
  ...over,
});

describe('SlaDigestSettingsService', () => {
  let repo: { findOneBy: jest.Mock; save: jest.Mock; create: jest.Mock };
  let rpc: { callKw: jest.Mock };
  let svc: SlaDigestSettingsService;

  beforeEach(() => {
    repo = {
      findOneBy: jest.fn(),
      save: jest.fn(async (r: SlaDigestSettings) => r),
      create: jest.fn((r: Partial<SlaDigestSettings>) => r),
    };
    rpc = { callKw: jest.fn() };
    svc = new SlaDigestSettingsService(
      repo as unknown as Repository<SlaDigestSettings>,
      rpc as unknown as OdooSystemRpcService,
    );
  });

  it('la primera vez toma Soporte, Mantenimientos y Laboratorio por nombre', async () => {
    repo.findOneBy.mockResolvedValue(row());
    rpc.callKw.mockResolvedValue([
      { id: 1, name: 'Soporte Técnico' },
      { id: 2, name: 'Mantenimientos' },
      { id: 3, name: 'Laboratorio' },
      { id: 4, name: 'Ventas' },
    ]);

    const cfg = await svc.get();

    expect(cfg.teamIds).toEqual([1, 2, 3]);
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ teamIds: [1, 2, 3], teamsInitialized: true }));
  });

  it('ya inicializado con equipos vacíos no vuelve a consultar Odoo', async () => {
    repo.findOneBy.mockResolvedValue(row({ teamsInitialized: true }));

    const cfg = await svc.get();

    expect(cfg.teamIds).toEqual([]);
    expect(rpc.callKw).not.toHaveBeenCalled();
  });

  it('con Odoo caído devuelve sin equipos y no marca inicializado', async () => {
    repo.findOneBy.mockResolvedValue(row());
    rpc.callKw.mockRejectedValue(new Error('down'));

    const cfg = await svc.get();

    expect(cfg.teamIds).toEqual([]);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('update guarda solo los campos recibidos', async () => {
    repo.findOneBy.mockResolvedValue(row({ teamsInitialized: true, teamIds: [1] }));

    const cfg = await svc.update({ sendTime: '10:30', teamIds: [1, 3] });

    expect(cfg.sendTime).toBe('10:30');
    expect(cfg.teamIds).toEqual([1, 3]);
    expect(cfg.weekdays).toEqual([1, 2, 3, 4, 5]);
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ teamsInitialized: true }));
  });

  it('markSent guarda el día del envío', async () => {
    repo.findOneBy.mockResolvedValue(row({ teamsInitialized: true }));

    await svc.markSent('2026-12-18');

    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ lastSentOn: '2026-12-18' }));
  });
});
