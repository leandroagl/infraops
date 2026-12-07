import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TaskType } from '../tasks/task-type.enum';
import { DeviationRuleClientOverride } from './deviation-rule-client-override.entity';
import { DeviationRule } from './deviation-rule.entity';
import { DeviationRulesService } from './deviation-rules.service';
import { DeviationTypeSettings } from './deviation-type-settings.entity';

function rule(overrides: Partial<DeviationRule> = {}): DeviationRule {
  return {
    id: 'rule-1',
    taskType: TaskType.QNAP_MAINTENANCE,
    signalKey: 'maxUsedSpacePct',
    enabled: true,
    thresholdNumber: null,
    ticketTitle: null,
    ticketDescription: null,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  } as DeviationRule;
}

function override(overrides: Partial<DeviationRuleClientOverride> = {}): DeviationRuleClientOverride {
  return {
    id: 'ov-1',
    taskType: TaskType.QNAP_MAINTENANCE,
    signalKey: 'maxUsedSpacePct',
    clientId: 'client-1',
    enabled: true,
    thresholdNumber: null,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  } as DeviationRuleClientOverride;
}

describe('DeviationRulesService', () => {
  let service: DeviationRulesService;
  let ruleRepo: any;
  let typeRepo: any;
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
    typeRepo = repoMock();
    overrideRepo = repoMock();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeviationRulesService,
        { provide: getRepositoryToken(DeviationRule), useValue: ruleRepo },
        { provide: getRepositoryToken(DeviationTypeSettings), useValue: typeRepo },
        { provide: getRepositoryToken(DeviationRuleClientOverride), useValue: overrideRepo },
      ],
    }).compile();
    service = module.get(DeviationRulesService);
  });

  describe('getAvailableSignals', () => {
    it('incluye las señales de QNAP_MAINTENANCE con su taskType', () => {
      const qnap = service.getAvailableSignals().filter((s) => s.taskType === TaskType.QNAP_MAINTENANCE);
      expect(qnap.map((s) => s.key)).toEqual(['anyDiskWithError', 'maxUsedSpacePct']);
      expect(qnap[0].valueType).toBe('boolean');
    });

    it('no incluye tipos sin señales configuradas', () => {
      expect(service.getAvailableSignals().some((s) => s.taskType === TaskType.TERMINAL_MAINTENANCE)).toBe(false);
    });
  });

  describe('getEffectiveRules', () => {
    const effective = () => service.getEffectiveRules(TaskType.QNAP_MAINTENANCE, 'client-1');

    it('sin fila en deviation_rules la señal no se devuelve', async () => {
      expect(await effective()).toEqual([]);
    });

    it('fila habilitada sin umbral usa defaultThreshold del registry', async () => {
      ruleRepo.find.mockResolvedValue([rule()]);
      const [r] = await effective();
      expect(r.signal.key).toBe('maxUsedSpacePct');
      expect(r.thresholdNumber).toBe(90);
      expect(r.ruleId).toBe('rule-1');
    });

    it('fila con umbral propio lo usa', async () => {
      ruleRepo.find.mockResolvedValue([rule({ thresholdNumber: 80 })]);
      const [r] = await effective();
      expect(r.thresholdNumber).toBe(80);
    });

    it('fila deshabilitada no se devuelve', async () => {
      ruleRepo.find.mockResolvedValue([rule({ enabled: false })]);
      expect(await effective()).toEqual([]);
    });

    it('excepción con thresholdNumber pisa el umbral global para ese cliente', async () => {
      ruleRepo.find.mockResolvedValue([rule({ thresholdNumber: 80 })]);
      overrideRepo.find.mockResolvedValue([override({ thresholdNumber: 95 })]);
      const [r] = await effective();
      expect(r.thresholdNumber).toBe(95);
      expect(overrideRepo.find).toHaveBeenCalledWith({
        where: { taskType: TaskType.QNAP_MAINTENANCE, clientId: 'client-1' },
      });
    });

    it('excepción con thresholdNumber null mantiene el umbral global', async () => {
      ruleRepo.find.mockResolvedValue([rule({ thresholdNumber: 80 })]);
      overrideRepo.find.mockResolvedValue([override({ thresholdNumber: null })]);
      const [r] = await effective();
      expect(r.thresholdNumber).toBe(80);
    });

    it('excepción enabled=false excluye la señal solo para ese cliente', async () => {
      ruleRepo.find.mockResolvedValue([rule()]);
      overrideRepo.find.mockResolvedValue([override({ enabled: false })]);
      expect(await effective()).toEqual([]);
    });

    it('excepción para un cliente no habilita una regla global apagada', async () => {
      ruleRepo.find.mockResolvedValue([rule({ enabled: false })]);
      overrideRepo.find.mockResolvedValue([override({ enabled: true, thresholdNumber: 50 })]);
      expect(await effective()).toEqual([]);
    });

    it('excepción sin fila global no habilita la señal', async () => {
      overrideRepo.find.mockResolvedValue([override({ enabled: true })]);
      expect(await effective()).toEqual([]);
    });

    it('booleana devuelve thresholdNumber null', async () => {
      ruleRepo.find.mockResolvedValue([rule({ signalKey: 'anyDiskWithError' })]);
      const [r] = await effective();
      expect(r.signal.key).toBe('anyDiskWithError');
      expect(r.thresholdNumber).toBeNull();
    });

    it('tagIds salen de deviation_type_settings; [] si no hay fila', async () => {
      ruleRepo.find.mockResolvedValue([rule()]);
      expect((await effective())[0].tagIds).toEqual([]);
      typeRepo.findOne.mockResolvedValue({ taskType: TaskType.QNAP_MAINTENANCE, tagIds: [16] });
      expect((await effective())[0].tagIds).toEqual([16]);
    });

    it('copia ticketTitle y ticketDescription de la fila', async () => {
      ruleRepo.find.mockResolvedValue([rule({ ticketTitle: 'T', ticketDescription: 'D' })]);
      const [r] = await effective();
      expect(r.ticketTitle).toBe('T');
      expect(r.ticketDescription).toBe('D');
    });

    it('ignora filas de señales que ya no existen en el registry', async () => {
      ruleRepo.find.mockResolvedValue([rule({ signalKey: 'gone' })]);
      expect(await effective()).toEqual([]);
    });
  });

  describe('getCatalog', () => {
    it('devuelve un grupo por tipo con todas sus señales, apagadas y con defaultThreshold si no hay filas', async () => {
      const catalog = await service.getCatalog();
      expect(catalog.map((g) => g.taskType)).toEqual([
        TaskType.QNAP_MAINTENANCE,
        TaskType.VEEAM_BACKUP,
        TaskType.WINDOWS_DOMAIN_MAINTENANCE,
        TaskType.UPS_CONTROL,
        TaskType.AV_CONTROL,
      ]);
      const qnap = catalog[0];
      expect(qnap.tagIds).toEqual([]);
      expect(qnap.signals.map((s) => s.key)).toEqual(['anyDiskWithError', 'maxUsedSpacePct']);
      const space = qnap.signals[1];
      expect(space).toMatchObject({
        enabled: false,
        thresholdNumber: 90,
        operator: 'gte',
        phrase: { before: 'Espacio usado llega a', after: '% o más' },
        ticketTitle: null,
        ticketDescription: null,
        defaultTicketTitle: '[{tipo}] {cliente}: {señal} ({valor})',
        defaultTicketDescription: 'Durante el control de {tipo} se detectó un desvío: {señal} ({valor}).',
        overrides: [],
      });
      expect(qnap.signals[0]).toMatchObject({ valueType: 'boolean', operator: null, phrase: null, thresholdNumber: null });
    });

    it('usa filas, tags y excepciones guardadas (con clientName)', async () => {
      ruleRepo.find.mockResolvedValue([rule({ thresholdNumber: 85, ticketTitle: 'T' })]);
      typeRepo.find.mockResolvedValue([{ taskType: TaskType.QNAP_MAINTENANCE, tagIds: [16] }]);
      overrideRepo.find.mockResolvedValue([
        override({ thresholdNumber: 92, client: { id: 'client-1', name: 'ACME' } as any }),
      ]);
      const [qnap] = await service.getCatalog();
      expect(qnap.tagIds).toEqual([16]);
      expect(qnap.signals[1]).toMatchObject({ enabled: true, thresholdNumber: 85, ticketTitle: 'T' });
      expect(qnap.signals[1].overrides).toEqual([
        { id: 'ov-1', clientId: 'client-1', clientName: 'ACME', enabled: true, thresholdNumber: 92 },
      ]);
    });
  });

  describe('upsertRule', () => {
    it('crea la fila la primera vez con los defaults', async () => {
      const result = await service.upsertRule(TaskType.QNAP_MAINTENANCE, 'maxUsedSpacePct', { enabled: true });
      expect(ruleRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ taskType: TaskType.QNAP_MAINTENANCE, signalKey: 'maxUsedSpacePct', enabled: true }),
      );
      expect(result).toMatchObject({ key: 'maxUsedSpacePct', enabled: true, thresholdNumber: 90 });
    });

    it('actualiza la fila existente', async () => {
      ruleRepo.findOne.mockResolvedValue(rule({ enabled: true, thresholdNumber: 90 }));
      const result = await service.upsertRule(TaskType.QNAP_MAINTENANCE, 'maxUsedSpacePct', { thresholdNumber: 80 });
      expect(ruleRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'rule-1', thresholdNumber: 80, enabled: true }));
      expect(result.thresholdNumber).toBe(80);
    });

    it('ticketTitle vacío se guarda como null', async () => {
      ruleRepo.findOne.mockResolvedValue(rule({ ticketTitle: 'viejo' }));
      await service.upsertRule(TaskType.QNAP_MAINTENANCE, 'maxUsedSpacePct', { ticketTitle: '  ', ticketDescription: null });
      expect(ruleRepo.save).toHaveBeenCalledWith(expect.objectContaining({ ticketTitle: null, ticketDescription: null }));
    });

    it('thresholdNumber en señal booleana → 400', async () => {
      await expect(
        service.upsertRule(TaskType.QNAP_MAINTENANCE, 'anyDiskWithError', { thresholdNumber: 1 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('señal inexistente → 400', async () => {
      await expect(service.upsertRule(TaskType.QNAP_MAINTENANCE, 'nope', { enabled: true })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('updateTypeTags', () => {
    it('hace upsert en deviation_type_settings', async () => {
      const result = await service.updateTypeTags(TaskType.QNAP_MAINTENANCE, [16, 17]);
      expect(typeRepo.save).toHaveBeenCalledWith({ taskType: TaskType.QNAP_MAINTENANCE, tagIds: [16, 17] });
      expect(result).toEqual({ taskType: TaskType.QNAP_MAINTENANCE, tagIds: [16, 17] });
    });

    it('tipo sin señales → 400', async () => {
      await expect(service.updateTypeTags(TaskType.SITE_VISIT, [1])).rejects.toThrow(BadRequestException);
    });
  });

  describe('overrides', () => {
    beforeEach(() => {
      overrideRepo.save.mockImplementation(async (e: any) => ({ id: 'ov-new', ...e }));
    });

    it('createOverride guarda y devuelve la vista con clientName', async () => {
      overrideRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(override({ id: 'ov-new', thresholdNumber: 92, client: { name: 'ACME' } as any }));
      const result = await service.createOverride(TaskType.QNAP_MAINTENANCE, 'maxUsedSpacePct', {
        clientId: 'client-1',
        enabled: true,
        thresholdNumber: 92,
      });
      expect(overrideRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ taskType: TaskType.QNAP_MAINTENANCE, signalKey: 'maxUsedSpacePct', clientId: 'client-1', thresholdNumber: 92 }),
      );
      expect(result).toEqual({ id: 'ov-new', clientId: 'client-1', clientName: 'ACME', enabled: true, thresholdNumber: 92 });
    });

    it('createOverride duplicado → 409', async () => {
      overrideRepo.findOne.mockResolvedValue(override());
      await expect(
        service.createOverride(TaskType.QNAP_MAINTENANCE, 'maxUsedSpacePct', { clientId: 'client-1', enabled: false }),
      ).rejects.toThrow(ConflictException);
    });

    it('createOverride con thresholdNumber en booleana → 400', async () => {
      await expect(
        service.createOverride(TaskType.QNAP_MAINTENANCE, 'anyDiskWithError', { clientId: 'client-1', enabled: true, thresholdNumber: 3 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updateOverride cambia umbral y enabled', async () => {
      overrideRepo.findOne.mockResolvedValue(override({ client: { name: 'ACME' } as any }));
      const result = await service.updateOverride('ov-1', { enabled: false, thresholdNumber: null });
      expect(overrideRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'ov-1', enabled: false, thresholdNumber: null }));
      expect(result.enabled).toBe(false);
    });

    it('updateOverride inexistente → 404', async () => {
      await expect(service.updateOverride('x', { enabled: false })).rejects.toThrow(NotFoundException);
    });

    it('removeOverride borra; inexistente → 404', async () => {
      overrideRepo.findOne.mockResolvedValueOnce(override());
      await service.removeOverride('ov-1');
      expect(overrideRepo.remove).toHaveBeenCalled();
      await expect(service.removeOverride('x')).rejects.toThrow(NotFoundException);
    });
  });
});
