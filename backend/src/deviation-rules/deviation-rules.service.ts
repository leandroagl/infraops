import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { getDeviationSignals } from '../maintenance-logs/deviation-signals/deviation-signals.registry';
import { DeviationSignal } from '../maintenance-logs/deviation-signals/deviation-signal.interface';
import { TaskType } from '../tasks/task-type.enum';
import { DeviationRuleClientOverride } from './deviation-rule-client-override.entity';
import { DeviationRule } from './deviation-rule.entity';
import { DeviationTypeSettings } from './deviation-type-settings.entity';

export interface AvailableDeviationSignal {
  taskType: TaskType;
  key: string;
  label: string;
  valueType: 'number' | 'boolean';
}

/** Regla lista para evaluar: config global + excepción del cliente ya aplicadas. */
export interface EffectiveDeviationRule {
  ruleId: string;
  signal: DeviationSignal<unknown>;
  /** Umbral efectivo; null en señales booleanas. */
  thresholdNumber: number | null;
  tagIds: number[];
  ticketTitle: string | null;
  ticketDescription: string | null;
}

@Injectable()
export class DeviationRulesService {
  constructor(
    @InjectRepository(DeviationRule)
    private readonly ruleRepo: Repository<DeviationRule>,
    @InjectRepository(DeviationTypeSettings)
    private readonly typeRepo: Repository<DeviationTypeSettings>,
    @InjectRepository(DeviationRuleClientOverride)
    private readonly overrideRepo: Repository<DeviationRuleClientOverride>,
  ) {}

  getAvailableSignals(): AvailableDeviationSignal[] {
    return Object.values(TaskType).flatMap((taskType) =>
      getDeviationSignals(taskType).map((signal) => ({
        taskType,
        key: signal.key,
        label: signal.label,
        valueType: signal.valueType,
      })),
    );
  }

  async getEffectiveRules(taskType: TaskType, clientId: string): Promise<EffectiveDeviationRule[]> {
    const [rules, settings, overrides] = await Promise.all([
      this.ruleRepo.find({ where: { taskType } }),
      this.typeRepo.findOne({ where: { taskType } }),
      this.overrideRepo.find({ where: { taskType, clientId } }),
    ]);
    const signals = getDeviationSignals(taskType);
    const tagIds = settings?.tagIds ?? [];

    return rules.flatMap((rule) => {
      const signal = signals.find((s) => s.key === rule.signalKey);
      if (!signal || !rule.enabled) return [];
      const ov = overrides.find((o) => o.signalKey === rule.signalKey);
      if (ov && !ov.enabled) return [];

      const thresholdNumber =
        signal.valueType === 'number'
          ? (ov?.thresholdNumber ?? rule.thresholdNumber ?? signal.defaultThreshold ?? null)
          : null;

      return [{
        ruleId: rule.id,
        signal,
        thresholdNumber,
        tagIds,
        ticketTitle: rule.ticketTitle,
        ticketDescription: rule.ticketDescription,
      }];
    });
  }
}
