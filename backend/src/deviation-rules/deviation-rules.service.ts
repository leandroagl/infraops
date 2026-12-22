import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { getDeviationSignals, getDeviationTaskTypes } from '../maintenance-logs/deviation-signals/deviation-signals.registry';
import { DeviationSignal, DeviationSignalPhrase } from '../maintenance-logs/deviation-signals/deviation-signal.interface';
import { DeviationOperator } from './deviation-operator.enum';
import {
  DEFAULT_DEVIATION_TICKET_DESCRIPTION,
  DEFAULT_DEVIATION_TICKET_TITLE,
} from './deviation-ticket-defaults';
import { CreateDeviationOverrideDto } from './dto/create-deviation-override.dto';
import { UpdateDeviationOverrideDto } from './dto/update-deviation-override.dto';
import { UpsertDeviationRuleDto } from './dto/upsert-deviation-rule.dto';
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

export interface DeviationOverrideView {
  id: string;
  clientId: string;
  clientName: string;
  enabled: boolean;
  thresholdNumber: number | null;
}

export interface DeviationCatalogSignal {
  key: string;
  label: string;
  valueType: 'number' | 'boolean';
  operator: DeviationOperator | null;
  phrase: DeviationSignalPhrase | null;
  enabled: boolean;
  /** Umbral global efectivo (default del registry si no hay config); null en booleanas. */
  thresholdNumber: number | null;
  ticketTitle: string | null;
  ticketDescription: string | null;
  defaultTicketTitle: string;
  defaultTicketDescription: string;
  overrides: DeviationOverrideView[];
}

export interface DeviationCatalogGroup {
  taskType: TaskType;
  tagIds: number[];
  signals: DeviationCatalogSignal[];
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

  async getCatalog(): Promise<DeviationCatalogGroup[]> {
    const [rules, settings, overrides] = await Promise.all([
      this.ruleRepo.find(),
      this.typeRepo.find(),
      this.overrideRepo.find({ relations: {
        client: true,
      } }),
    ]);

    return getDeviationTaskTypes().map((taskType) => ({
      taskType,
      tagIds: settings.find((s) => s.taskType === taskType)?.tagIds ?? [],
      signals: getDeviationSignals(taskType).map((signal) =>
        this.toCatalogSignal(
          signal,
          rules.find((r) => r.taskType === taskType && r.signalKey === signal.key) ?? null,
          overrides.filter((o) => o.taskType === taskType && o.signalKey === signal.key),
        ),
      ),
    }));
  }

  async upsertRule(taskType: TaskType, signalKey: string, dto: UpsertDeviationRuleDto): Promise<DeviationCatalogSignal> {
    const signal = this.resolveSignal(taskType, signalKey);
    this.assertThresholdAllowed(signal, dto.thresholdNumber);

    const rule =
      (await this.ruleRepo.findOne({ where: { taskType, signalKey } })) ??
      this.ruleRepo.create({
        taskType,
        signalKey,
        enabled: false,
        thresholdNumber: null,
        ticketTitle: null,
        ticketDescription: null,
      });

    if (dto.enabled !== undefined) rule.enabled = dto.enabled;
    if (dto.thresholdNumber !== undefined) rule.thresholdNumber = dto.thresholdNumber;
    if (dto.ticketTitle !== undefined) rule.ticketTitle = this.emptyToNull(dto.ticketTitle);
    if (dto.ticketDescription !== undefined) rule.ticketDescription = this.emptyToNull(dto.ticketDescription);

    const saved = await this.ruleRepo.save(rule);
    const overrides = await this.overrideRepo.find({ where: { taskType, signalKey }, relations: {
      client: true,
    } });
    return this.toCatalogSignal(signal, saved, overrides);
  }

  async updateTypeTags(taskType: TaskType, tagIds: number[]): Promise<{ taskType: TaskType; tagIds: number[] }> {
    if (!getDeviationTaskTypes().includes(taskType)) {
      throw new BadRequestException(`El tipo de tarea ${taskType} no tiene señales de desvío`);
    }
    await this.typeRepo.save({ taskType, tagIds });
    return { taskType, tagIds };
  }

  async createOverride(
    taskType: TaskType,
    signalKey: string,
    dto: CreateDeviationOverrideDto,
  ): Promise<DeviationOverrideView> {
    const signal = this.resolveSignal(taskType, signalKey);
    this.assertThresholdAllowed(signal, dto.thresholdNumber);

    const existing = await this.overrideRepo.findOne({ where: { taskType, signalKey, clientId: dto.clientId } });
    if (existing) {
      throw new ConflictException('Ese cliente ya tiene una excepción para esta señal');
    }

    const saved = await this.overrideRepo.save(
      this.overrideRepo.create({
        taskType,
        signalKey,
        clientId: dto.clientId,
        enabled: dto.enabled,
        thresholdNumber: dto.thresholdNumber ?? null,
      }),
    );
    return this.loadOverrideView(saved.id);
  }

  async updateOverride(id: string, dto: UpdateDeviationOverrideDto): Promise<DeviationOverrideView> {
    const existing = await this.findOverrideOrFail(id);
    const signal = this.resolveSignal(existing.taskType, existing.signalKey);
    this.assertThresholdAllowed(signal, dto.thresholdNumber ?? undefined);

    if (dto.enabled !== undefined) existing.enabled = dto.enabled;
    if (dto.thresholdNumber !== undefined) existing.thresholdNumber = dto.thresholdNumber;
    const saved = await this.overrideRepo.save(existing);
    return this.toOverrideView({ ...saved, client: existing.client });
  }

  async removeOverride(id: string): Promise<void> {
    const existing = await this.findOverrideOrFail(id);
    await this.overrideRepo.remove(existing);
  }

  private toCatalogSignal(
    signal: DeviationSignal<unknown>,
    rule: DeviationRule | null,
    overrides: DeviationRuleClientOverride[],
  ): DeviationCatalogSignal {
    const isNumber = signal.valueType === 'number';
    return {
      key: signal.key,
      label: signal.label,
      valueType: signal.valueType,
      operator: signal.operator ?? null,
      phrase: signal.phrase ?? null,
      enabled: rule?.enabled ?? false,
      thresholdNumber: isNumber ? (rule?.thresholdNumber ?? signal.defaultThreshold ?? null) : null,
      ticketTitle: rule?.ticketTitle ?? null,
      ticketDescription: rule?.ticketDescription ?? null,
      defaultTicketTitle: DEFAULT_DEVIATION_TICKET_TITLE,
      defaultTicketDescription: DEFAULT_DEVIATION_TICKET_DESCRIPTION,
      overrides: overrides.map((o) => this.toOverrideView(o)),
    };
  }

  private toOverrideView(o: DeviationRuleClientOverride): DeviationOverrideView {
    return {
      id: o.id,
      clientId: o.clientId,
      clientName: o.client?.name ?? '',
      enabled: o.enabled,
      thresholdNumber: o.thresholdNumber,
    };
  }

  private async loadOverrideView(id: string): Promise<DeviationOverrideView> {
    return this.toOverrideView(await this.findOverrideOrFail(id));
  }

  private async findOverrideOrFail(id: string): Promise<DeviationRuleClientOverride> {
    const found = await this.overrideRepo.findOne({ where: { id }, relations: {
      client: true,
    } });
    if (!found) throw new NotFoundException('Excepción no encontrada');
    return found;
  }

  private resolveSignal(taskType: TaskType, signalKey: string): DeviationSignal<unknown> {
    const signal = getDeviationSignals(taskType).find((s) => s.key === signalKey);
    if (!signal) {
      throw new BadRequestException(`La señal "${signalKey}" no existe para el tipo de tarea ${taskType}`);
    }
    return signal;
  }

  private assertThresholdAllowed(signal: DeviationSignal<unknown>, thresholdNumber: number | undefined): void {
    if (signal.valueType === 'boolean' && thresholdNumber !== undefined && thresholdNumber !== null) {
      throw new BadRequestException(`La señal "${signal.key}" es booleana: no admite umbral`);
    }
  }

  private emptyToNull(value: string | null): string | null {
    return value?.trim() ? value : null;
  }
}
