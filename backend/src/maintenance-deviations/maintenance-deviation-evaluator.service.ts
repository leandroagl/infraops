import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { Task } from '../tasks/task.entity';
import { DeviationOperator } from '../deviation-rules/deviation-operator.enum';
import { DeviationRulesService, EffectiveDeviationRule } from '../deviation-rules/deviation-rules.service';
import { MaintenanceDeviation } from './maintenance-deviation.entity';
import { MaintenanceDeviationStatus } from './maintenance-deviation-status.enum';

@Injectable()
export class MaintenanceDeviationEvaluatorService {
  constructor(
    @InjectRepository(MaintenanceDeviation)
    private readonly repo: Repository<MaintenanceDeviation>,
    private readonly deviationRulesService: DeviationRulesService,
  ) {}

  async evaluate(log: MaintenanceLog, task: Task): Promise<MaintenanceDeviation[]> {
    const rules = await this.deviationRulesService.getEffectiveRules(task.type, task.clientId);
    const created: MaintenanceDeviation[] = [];

    for (const rule of rules) {
      const value = rule.signal.compute(log.payload);
      if (value === null) continue;
      if (!this.matches(rule, value)) continue;

      const existing = await this.repo.findOne({
        where: { logId: log.id, signalKey: rule.signal.key },
      });
      if (existing) continue;

      const deviation = this.repo.create({
        logId: log.id,
        taskId: task.id,
        ruleId: rule.ruleId,
        taskType: task.type,
        signalKey: rule.signal.key,
        operator: rule.signal.operator ?? DeviationOperator.EQ,
        thresholdNumber: rule.thresholdNumber,
        thresholdBoolean: null,
        detectedValueNumber: typeof value === 'number' ? value : null,
        detectedValueBoolean: typeof value === 'boolean' ? value : null,
        helpdeskTeamId: null,
        tagIds: rule.tagIds,
        ticketTitle: rule.ticketTitle,
        ticketDescription: rule.ticketDescription,
        status: MaintenanceDeviationStatus.PENDING,
      });
      created.push(await this.repo.save(deviation));
    }

    return created;
  }

  private matches(rule: EffectiveDeviationRule, value: number | boolean): boolean {
    if (typeof value === 'boolean') return value;
    const threshold = rule.thresholdNumber;
    if (threshold === null) return false;
    switch (rule.signal.operator) {
      case DeviationOperator.GT:
        return value > threshold;
      case DeviationOperator.GTE:
        return value >= threshold;
      case DeviationOperator.LT:
        return value < threshold;
      case DeviationOperator.LTE:
        return value <= threshold;
      case DeviationOperator.EQ:
        return value === threshold;
      default:
        return false;
    }
  }
}
