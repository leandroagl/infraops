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
});
