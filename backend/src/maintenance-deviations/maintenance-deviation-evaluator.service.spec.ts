import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TaskStatus } from '../tasks/task-status.enum';
import { TaskType } from '../tasks/task-type.enum';
import { Task } from '../tasks/task.entity';
import { QnapPayload } from '../maintenance-logs/log-item.interface';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { DeviationOperator } from '../deviation-rules/deviation-operator.enum';
import { DeviationRulesService, EffectiveDeviationRule } from '../deviation-rules/deviation-rules.service';
import { getDeviationSignals } from '../maintenance-logs/deviation-signals/deviation-signals.registry';
import { MaintenanceDeviationEvaluatorService } from './maintenance-deviation-evaluator.service';
import { MaintenanceDeviation } from './maintenance-deviation.entity';
import { MaintenanceDeviationStatus } from './maintenance-deviation-status.enum';

function effective(overrides: Partial<EffectiveDeviationRule> & { taskType?: TaskType; signalKey?: string } = {}): EffectiveDeviationRule {
  const { taskType = TaskType.QNAP_MAINTENANCE, signalKey = 'maxUsedSpacePct', ...rest } = overrides;
  return {
    ruleId: 'rule-1',
    signal: getDeviationSignals(taskType).find((s) => s.key === signalKey)!,
    thresholdNumber: 90,
    tagIds: [16],
    ticketTitle: null,
    ticketDescription: null,
    ...rest,
  };
}

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    clientId: 'client-1',
    client: null as any,
    technicianId: 'tech-1',
    technician: null,
    type: TaskType.QNAP_MAINTENANCE,
    status: TaskStatus.IN_PROGRESS,
    scheduledDate: '2026-06-01',
    completedDate: null,
    expirationType: null,
    odooTicketId: null,
    docGapCount: null,
    docGapStart: null,
    createdAt: new Date('2026-05-01'),
    ...overrides,
  };
}

function log(payload: QnapPayload, overrides: Partial<MaintenanceLog> = {}): MaintenanceLog {
  return {
    id: 'log-1',
    taskId: 'task-1',
    task: null as any,
    technicianId: 'tech-1',
    technician: null as any,
    payload,
    notes: null,
    registeredAt: new Date('2026-06-01'),
    ...overrides,
  };
}

function qnapPayload(overrides: Partial<QnapPayload['qnap'][number]> = {}): QnapPayload {
  return {
    type: 'QNAP_MAINTENANCE',
    qnap: [
      {
        deviceId: 1,
        deviceName: 'NAS-1',
        diskCount: 4,
        totalSpaceGB: 100,
        usedSpaceGB: 95,
        disksWithError: [],
        raidStatus: 'ok',
        firmwareVersion: '5.0',
        firmwareUpdated: true,
        ...overrides,
      },
    ],
  };
}

describe('MaintenanceDeviationEvaluatorService', () => {
  let service: MaintenanceDeviationEvaluatorService;
  let deviationRepo: any;
  let deviationRulesService: { getEffectiveRules: jest.Mock };

  beforeEach(async () => {
    deviationRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((data) => data),
      save: jest.fn(async (e) => e),
    };
    deviationRulesService = { getEffectiveRules: jest.fn().mockResolvedValue([]) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MaintenanceDeviationEvaluatorService,
        { provide: getRepositoryToken(MaintenanceDeviation), useValue: deviationRepo },
        { provide: DeviationRulesService, useValue: deviationRulesService },
      ],
    }).compile();

    service = module.get(MaintenanceDeviationEvaluatorService);
  });

  it('pide las reglas efectivas para el tipo y el cliente de la tarea', async () => {
    await service.evaluate(log(qnapPayload()), task());
    expect(deviationRulesService.getEffectiveRules).toHaveBeenCalledWith(TaskType.QNAP_MAINTENANCE, 'client-1');
  });

  it('crea una detección PENDING con el snapshot de la regla efectiva', async () => {
    deviationRulesService.getEffectiveRules.mockResolvedValue([
      effective({ ticketTitle: 'T', ticketDescription: 'D' }),
    ]);

    const result = await service.evaluate(log(qnapPayload({ usedSpaceGB: 95 })), task());

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      status: MaintenanceDeviationStatus.PENDING,
      logId: 'log-1',
      taskId: 'task-1',
      ruleId: 'rule-1',
      taskType: TaskType.QNAP_MAINTENANCE,
      signalKey: 'maxUsedSpacePct',
      operator: DeviationOperator.GTE,
      thresholdNumber: 90,
      thresholdBoolean: null,
      detectedValueNumber: 95,
      detectedValueBoolean: null,
      helpdeskTeamId: null,
      tagIds: [16],
      ticketTitle: 'T',
      ticketDescription: 'D',
    });
    expect(deviationRepo.save).toHaveBeenCalled();
  });

  it('numérica usa el operador del registry: maxUsedSpacePct 90 con umbral 90 dispara (gte)', async () => {
    deviationRulesService.getEffectiveRules.mockResolvedValue([effective({ thresholdNumber: 90 })]);
    const result = await service.evaluate(log(qnapPayload({ usedSpaceGB: 90 })), task());
    expect(result).toHaveLength(1);
  });

  it('no crea nada cuando la señal no supera el umbral', async () => {
    deviationRulesService.getEffectiveRules.mockResolvedValue([effective()]);
    const result = await service.evaluate(log(qnapPayload({ usedSpaceGB: 50 })), task());
    expect(result).toHaveLength(0);
    expect(deviationRepo.save).not.toHaveBeenCalled();
  });

  it('no evalúa si la señal devuelve null (sin datos)', async () => {
    deviationRulesService.getEffectiveRules.mockResolvedValue([effective()]);
    const result = await service.evaluate(log({ type: 'QNAP_MAINTENANCE', qnap: [] }), task());
    expect(result).toHaveLength(0);
  });

  it('no duplica si ya existe una detección para ese log + señal', async () => {
    deviationRulesService.getEffectiveRules.mockResolvedValue([effective()]);
    deviationRepo.findOne.mockResolvedValue({ id: 'existing' });
    const result = await service.evaluate(log(qnapPayload({ usedSpaceGB: 95 })), task());
    expect(result).toHaveLength(0);
  });

  it('booleana dispara cuando compute devuelve true', async () => {
    deviationRulesService.getEffectiveRules.mockResolvedValue([
      effective({ taskType: TaskType.VEEAM_BACKUP, signalKey: 'anyVmWithoutBackup', thresholdNumber: null }),
    ]);
    const veeamPayload = {
      type: 'VEEAM_BACKUP' as const,
      notes: null,
      vms: [{ vmName: 'VM1', coverage: 'no_backup' as const, fullsInMonth: null }],
    };
    const result = await service.evaluate(
      log(veeamPayload as any, { taskId: 'task-2' }),
      task({ id: 'task-2', type: TaskType.VEEAM_BACKUP }),
    );
    expect(result).toHaveLength(1);
    expect(result[0].detectedValueBoolean).toBe(true);
    expect(result[0].operator).toBe(DeviationOperator.EQ);
    expect(result[0].thresholdBoolean).toBeNull();
  });

  it('booleana no dispara cuando compute devuelve false', async () => {
    deviationRulesService.getEffectiveRules.mockResolvedValue([
      effective({ signalKey: 'anyDiskWithError', thresholdNumber: null }),
    ]);
    const result = await service.evaluate(log(qnapPayload({ disksWithError: [] })), task());
    expect(result).toHaveLength(0);
  });
});
