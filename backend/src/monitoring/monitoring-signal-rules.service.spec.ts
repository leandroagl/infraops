import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { MonitoringSignalClientOverride } from './entities/monitoring-signal-client-override.entity';
import { MonitoringSignalRule } from './entities/monitoring-signal-rule.entity';
import { MonitoringSignalRulesService } from './monitoring-signal-rules.service';

function rule(overrides: Partial<MonitoringSignalRule> = {}): MonitoringSignalRule {
  return {
    id: 'rule-1',
    signalKey: 'backup.stale',
    enabled: true,
    autoTicket: false,
    thresholdNumber: null,
    ticketTitle: null,
    ticketDescription: null,
    autoTicketSince: null,
    ...overrides,
  } as MonitoringSignalRule;
}

function override(overrides: Partial<MonitoringSignalClientOverride> = {}): MonitoringSignalClientOverride {
  return {
    id: 'ov-1',
    signalKey: 'backup.stale',
    clientId: 'c1',
    enabled: true,
    thresholdNumber: null,
    ...overrides,
  } as MonitoringSignalClientOverride;
}

describe('MonitoringSignalRulesService', () => {
  let service: MonitoringSignalRulesService;
  let ruleRepo: any;
  let overrideRepo: any;

  const repoMock = () => ({
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((data) => data),
    save: jest.fn(async (e) => e),
    remove: jest.fn(async (e) => e),
  });

  beforeEach(async () => {
    ruleRepo = repoMock();
    overrideRepo = repoMock();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MonitoringSignalRulesService,
        { provide: getRepositoryToken(MonitoringSignalRule), useValue: ruleRepo },
        { provide: getRepositoryToken(MonitoringSignalClientOverride), useValue: overrideRepo },
      ],
    }).compile();
    service = module.get(MonitoringSignalRulesService);
  });

  describe('getCatalog', () => {
    it('sin filas devuelve las 4 señales de Backups activas, sin auto-ticket y con umbral default solo en stale', async () => {
      const catalog = await service.getCatalog('BACKUP');
      expect(catalog).toHaveLength(4);
      expect(catalog.every((s) => s.enabled && !s.autoTicket)).toBe(true);
      expect(catalog.find((s) => s.key === 'backup.stale')?.thresholdNumber).toBe(48);
      expect(catalog.filter((s) => s.key !== 'backup.stale').every((s) => s.thresholdNumber === null)).toBe(true);
      expect(catalog[0].defaultTicketTitle).toBe('[Backup] {cliente}: {señal}');
    });

    it('rechaza fuentes fuera del catálogo', async () => {
      await expect(service.getCatalog('EXPIRATION' as any)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('upsertRule', () => {
    it('guarda el umbral de una señal numérica', async () => {
      const result = await service.upsertRule('backup.stale', { thresholdNumber: 170 });
      expect(ruleRepo.save).toHaveBeenCalled();
      expect(result.thresholdNumber).toBe(170);
    });

    it('rechaza umbral negativo', async () => {
      await expect(service.upsertRule('backup.stale', { thresholdNumber: -1 })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rechaza umbral en una señal booleana', async () => {
      await expect(service.upsertRule('backup.failed', { thresholdNumber: 5 })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('clave desconocida o de vencimientos: BadRequest', async () => {
      await expect(service.upsertRule('nope', { enabled: false })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.upsertRule('expiration.domain', { enabled: false })).rejects.toBeInstanceOf(BadRequestException);
    });

    describe('autoTicketSince al re-habilitar', () => {
      it('(a) enabled false -> true con autoTicket true setea since', async () => {
        ruleRepo.findOne.mockResolvedValue(rule({ enabled: false, autoTicket: true, autoTicketSince: new Date('2026-01-01') }));
        const before = Date.now();
        await service.upsertRule('backup.stale', { enabled: true });
        expect((ruleRepo.save.mock.calls[0][0] as MonitoringSignalRule).autoTicketSince!.getTime()).toBeGreaterThanOrEqual(before);
      });

      it('(a) con autoTicket false no toca since', async () => {
        ruleRepo.findOne.mockResolvedValue(rule({ enabled: false, autoTicket: false, autoTicketSince: null }));
        await service.upsertRule('backup.stale', { enabled: true });
        expect((ruleRepo.save.mock.calls[0][0] as MonitoringSignalRule).autoTicketSince).toBeNull();
      });

      it('(b) override enabled false -> true con autoTicket true setea since de la regla', async () => {
        overrideRepo.findOne.mockResolvedValue({ ...override({ enabled: false }), client: { name: 'ACME' } });
        ruleRepo.findOne.mockResolvedValue(rule({ autoTicket: true, autoTicketSince: new Date('2026-01-01') }));
        const before = Date.now();
        await service.updateOverride('ov-1', { enabled: true });
        expect((ruleRepo.save.mock.calls[0][0] as MonitoringSignalRule).autoTicketSince!.getTime()).toBeGreaterThanOrEqual(before);
      });

      it('(b) con autoTicket false no guarda la regla', async () => {
        overrideRepo.findOne.mockResolvedValue({ ...override({ enabled: false }), client: { name: 'ACME' } });
        ruleRepo.findOne.mockResolvedValue(rule({ autoTicket: false }));
        await service.updateOverride('ov-1', { enabled: true });
        expect(ruleRepo.save).not.toHaveBeenCalled();
      });

      it('(c) borrar un override enabled=false con autoTicket true setea since', async () => {
        overrideRepo.findOne.mockResolvedValue({ ...override({ enabled: false }), client: { name: 'ACME' } });
        ruleRepo.findOne.mockResolvedValue(rule({ autoTicket: true }));
        const before = Date.now();
        await service.removeOverride('ov-1');
        expect((ruleRepo.save.mock.calls[0][0] as MonitoringSignalRule).autoTicketSince!.getTime()).toBeGreaterThanOrEqual(before);
      });

      it('(c) borrar un override enabled=true no toca la regla', async () => {
        overrideRepo.findOne.mockResolvedValue({ ...override({ enabled: true }), client: { name: 'ACME' } });
        ruleRepo.findOne.mockResolvedValue(rule({ autoTicket: true }));
        await service.removeOverride('ov-1');
        expect(ruleRepo.save).not.toHaveBeenCalled();
      });
    });

    it('autoTicket false -> true setea autoTicketSince', async () => {
      ruleRepo.findOne.mockResolvedValue(rule({ autoTicket: false }));
      const before = Date.now();
      await service.upsertRule('backup.stale', { autoTicket: true });
      const saved = ruleRepo.save.mock.calls[0][0] as MonitoringSignalRule;
      expect(saved.autoTicket).toBe(true);
      expect(saved.autoTicketSince!.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('autoTicket ya true no cambia autoTicketSince', async () => {
      const since = new Date('2026-01-01');
      ruleRepo.findOne.mockResolvedValue(rule({ autoTicket: true, autoTicketSince: since }));
      await service.upsertRule('backup.stale', { autoTicket: true });
      expect((ruleRepo.save.mock.calls[0][0] as MonitoringSignalRule).autoTicketSince).toBe(since);
    });

    it('sin regla previa, autoTicket true también setea autoTicketSince', async () => {
      await service.upsertRule('backup.failed', { autoTicket: true });
      expect((ruleRepo.save.mock.calls[0][0] as MonitoringSignalRule).autoTicketSince).toBeInstanceOf(Date);
    });
  });

  describe('getEffective', () => {
    it('sin filas: activa y umbral default', async () => {
      const eff = await service.getEffective();
      expect(eff.resolve('backup.stale', 'c1')).toEqual({ enabled: true, threshold: 48 });
      expect(eff.resolve('backup.failed', null)).toEqual({ enabled: true, threshold: null });
      expect(eff.rule('backup.failed')).toEqual({
        autoTicket: false,
        autoTicketSince: null,
        ticketTitle: null,
        ticketDescription: null,
      });
    });

    it('override con umbral pisa el global solo para ese cliente', async () => {
      overrideRepo.find.mockResolvedValue([override({ thresholdNumber: 170 })]);
      const eff = await service.getEffective();
      expect(eff.resolve('backup.stale', 'c1')).toEqual({ enabled: true, threshold: 170 });
      expect(eff.resolve('backup.stale', 'c2')).toEqual({ enabled: true, threshold: 48 });
    });

    it('override enabled=false apaga la señal para ese cliente', async () => {
      overrideRepo.find.mockResolvedValue([override({ enabled: false })]);
      const eff = await service.getEffective();
      expect(eff.resolve('backup.stale', 'c1').enabled).toBe(false);
      expect(eff.resolve('backup.stale', 'c2').enabled).toBe(true);
    });

    it('regla global apagada apaga para todos', async () => {
      ruleRepo.find.mockResolvedValue([rule({ enabled: false })]);
      overrideRepo.find.mockResolvedValue([override({ enabled: true })]);
      const eff = await service.getEffective();
      expect(eff.resolve('backup.stale', 'c1').enabled).toBe(false);
      expect(eff.resolve('backup.stale', 'c2').enabled).toBe(false);
    });
  });

  describe('overrides', () => {
    it('createOverride duplicado: Conflict', async () => {
      overrideRepo.findOne.mockResolvedValue(override());
      await expect(
        service.createOverride('backup.stale', { clientId: 'c1', enabled: false }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('createOverride guarda y devuelve la vista', async () => {
      overrideRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...override({ id: 'new', thresholdNumber: 100 }), client: { name: 'ACME' } });
      const view = await service.createOverride('backup.stale', { clientId: 'c1', enabled: true, thresholdNumber: 100 });
      expect(view).toEqual({ id: 'new', clientId: 'c1', clientName: 'ACME', enabled: true, thresholdNumber: 100 });
    });

    it('createOverride con umbral en booleana: BadRequest', async () => {
      await expect(
        service.createOverride('backup.failed', { clientId: 'c1', enabled: true, thresholdNumber: 1 }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('updateOverride / removeOverride: NotFound si no existe', async () => {
      await expect(service.updateOverride('x', { enabled: false })).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.removeOverride('x')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('updateOverride cambia enabled', async () => {
      overrideRepo.findOne.mockResolvedValue({ ...override(), client: { name: 'ACME' } });
      const view = await service.updateOverride('ov-1', { enabled: false });
      expect(view.enabled).toBe(false);
    });
  });

  describe('PRTG', () => {
    it('getCatalog(PRTG) devuelve las 5 señales con umbral 3/3/3/3/5 y sin auto-ticket', async () => {
      const catalog = await service.getCatalog('PRTG');
      expect(catalog.map((c) => c.key)).toEqual([
        'prtg.sensor_down', 'prtg.sensor_warning', 'prtg.device_down', 'prtg.probe_disconnected', 'prtg.multiple_alerts',
      ]);
      expect(catalog.map((c) => c.thresholdNumber)).toEqual([3, 3, 3, 3, 5]);
      expect(catalog.every((c) => c.autoTicket === false)).toBe(true);
      expect(catalog[0].defaultTicketTitle).toBe('[PRTG] {cliente}: {señal}');
    });

    it('resolve de una señal PRTG sin regla guardada devuelve el umbral default', async () => {
      const effective = await service.getEffective();
      expect(effective.resolve('prtg.sensor_down', 'c1')).toEqual({ enabled: true, threshold: 3 });
      expect(effective.resolve('prtg.multiple_alerts', null)).toEqual({ enabled: true, threshold: 5 });
    });

    it('upsertRule acepta una señal PRTG', async () => {
      const view = await service.upsertRule('prtg.sensor_down', { thresholdNumber: 10 });
      expect(view.thresholdNumber).toBe(10);
    });

    it('createOverride de una señal PRTG: 400', async () => {
      await expect(
        service.createOverride('prtg.sensor_down', { clientId: 'c1', enabled: false }),
      ).rejects.toThrow('PRTG no usa excepciones por cliente');
    });
  });
});
