import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CreateMonitoringOverrideDto,
  UpdateMonitoringOverrideDto,
  UpsertMonitoringRuleDto,
} from './dto/monitoring-signal-rules.dto';
import { MonitoringSignalClientOverride } from './entities/monitoring-signal-client-override.entity';
import { MonitoringSignalRule } from './entities/monitoring-signal-rule.entity';
import { CatalogSource, getCatalogSignals, MonitoringSignal } from './monitoring-signals.registry';
import { MONITORING_TICKET_DEFAULTS } from './monitoring-ticket-defaults';

export interface MonitoringOverrideView {
  id: string;
  clientId: string;
  clientName: string;
  enabled: boolean;
  thresholdNumber: number | null;
}

export interface MonitoringCatalogSignal {
  key: string;
  label: string;
  valueType: 'number' | 'boolean';
  phrase: { before: string; after: string } | null;
  enabled: boolean;
  autoTicket: boolean;
  /** Umbral global efectivo (default del registry si no hay config); null en booleanas. */
  thresholdNumber: number | null;
  ticketTitle: string | null;
  ticketDescription: string | null;
  defaultTicketTitle: string;
  defaultTicketDescription: string;
  overrides: MonitoringOverrideView[];
}

export interface EffectiveSignal {
  enabled: boolean;
  threshold: number | null;
}

export type SignalResolver = (signalKey: string, clientId: string | null) => EffectiveSignal;

export interface EffectiveRuleTicketConfig {
  autoTicket: boolean;
  autoTicketSince: Date | null;
  ticketTitle: string | null;
  ticketDescription: string | null;
}

/** Reglas globales + excepciones por cliente ya cargadas; se consulta sin ir a la DB. */
export class EffectiveMonitoringRules {
  constructor(
    private readonly rules: MonitoringSignalRule[],
    private readonly overrides: MonitoringSignalClientOverride[],
  ) {}

  readonly resolve: SignalResolver = (signalKey, clientId) => {
    const signal = getCatalogSignalOrNull(signalKey);
    const rule = this.rules.find((r) => r.signalKey === signalKey);
    const isNumber = signal?.valueType === 'number';
    const globalThreshold = isNumber ? (rule?.thresholdNumber ?? signal?.defaultThreshold ?? null) : null;
    if (rule && !rule.enabled) return { enabled: false, threshold: globalThreshold };

    const ov = clientId ? this.overrides.find((o) => o.signalKey === signalKey && o.clientId === clientId) : undefined;
    if (ov && !ov.enabled) return { enabled: false, threshold: globalThreshold };
    return { enabled: true, threshold: isNumber ? (ov?.thresholdNumber ?? globalThreshold) : null };
  };

  rule(signalKey: string): EffectiveRuleTicketConfig {
    const rule = this.rules.find((r) => r.signalKey === signalKey);
    return {
      autoTicket: rule?.autoTicket ?? false,
      autoTicketSince: rule?.autoTicketSince ?? null,
      ticketTitle: rule?.ticketTitle ?? null,
      ticketDescription: rule?.ticketDescription ?? null,
    };
  }
}

function getCatalogSignalOrNull(key: string): MonitoringSignal | null {
  return (
    [...getCatalogSignals('BACKUP'), ...getCatalogSignals('NETWORK'), ...getCatalogSignals('PRTG')].find((s) => s.key === key) ?? null
  );
}

@Injectable()
export class MonitoringSignalRulesService {
  constructor(
    @InjectRepository(MonitoringSignalRule)
    private readonly ruleRepo: Repository<MonitoringSignalRule>,
    @InjectRepository(MonitoringSignalClientOverride)
    private readonly overrideRepo: Repository<MonitoringSignalClientOverride>,
  ) {}

  async getCatalog(source: CatalogSource): Promise<MonitoringCatalogSignal[]> {
    if (source !== 'BACKUP' && source !== 'NETWORK' && source !== 'PRTG') {
      throw new BadRequestException(`La fuente ${String(source)} no tiene catálogo de señales`);
    }
    const [rules, overrides] = await Promise.all([
      this.ruleRepo.find(),
      this.overrideRepo.find({ relations: {
        client: true,
      } }),
    ]);
    return getCatalogSignals(source).map((signal) =>
      this.toCatalogSignal(
        signal,
        source,
        rules.find((r) => r.signalKey === signal.key) ?? null,
        overrides.filter((o) => o.signalKey === signal.key),
      ),
    );
  }

  async getEffective(): Promise<EffectiveMonitoringRules> {
    const [rules, overrides] = await Promise.all([this.ruleRepo.find(), this.overrideRepo.find()]);
    return new EffectiveMonitoringRules(rules, overrides);
  }

  async upsertRule(signalKey: string, dto: UpsertMonitoringRuleDto): Promise<MonitoringCatalogSignal> {
    const signal = this.resolveSignal(signalKey);
    this.assertThreshold(signal, dto.thresholdNumber);

    const rule =
      (await this.ruleRepo.findOne({ where: { signalKey } })) ??
      this.ruleRepo.create({
        signalKey,
        enabled: true,
        autoTicket: false,
        thresholdNumber: null,
        ticketTitle: null,
        ticketDescription: null,
        autoTicketSince: null,
      });

    // Re-habilitar no debe abrir tickets de lo que ya estaba activo: reinicia la ventana.
    const reEnabled = dto.enabled === true && !rule.enabled;
    if (dto.enabled !== undefined) rule.enabled = dto.enabled;
    if (dto.autoTicket !== undefined) {
      if (dto.autoTicket && !rule.autoTicket) rule.autoTicketSince = new Date();
      rule.autoTicket = dto.autoTicket;
    }
    if (reEnabled && rule.autoTicket) rule.autoTicketSince = new Date();
    if (dto.thresholdNumber !== undefined) rule.thresholdNumber = dto.thresholdNumber;
    if (dto.ticketTitle !== undefined) rule.ticketTitle = this.emptyToNull(dto.ticketTitle);
    if (dto.ticketDescription !== undefined) rule.ticketDescription = this.emptyToNull(dto.ticketDescription);

    const saved = await this.ruleRepo.save(rule);
    const overrides = await this.overrideRepo.find({ where: { signalKey }, relations: {
      client: true,
    } });
    return this.toCatalogSignal(signal, signal.source as CatalogSource, saved, overrides);
  }

  async createOverride(signalKey: string, dto: CreateMonitoringOverrideDto): Promise<MonitoringOverrideView> {
    const signal = this.resolveSignal(signalKey);
    if (signal.source === 'PRTG') throw new BadRequestException('PRTG no usa excepciones por cliente');
    this.assertThreshold(signal, dto.thresholdNumber);

    const existing = await this.overrideRepo.findOne({ where: { signalKey, clientId: dto.clientId } });
    if (existing) throw new ConflictException('Ese cliente ya tiene una excepción para esta señal');

    const saved = await this.overrideRepo.save(
      this.overrideRepo.create({
        signalKey,
        clientId: dto.clientId,
        enabled: dto.enabled,
        thresholdNumber: dto.thresholdNumber ?? null,
      }),
    );
    return this.toOverrideView(await this.findOverrideOrFail(saved.id));
  }

  async updateOverride(id: string, dto: UpdateMonitoringOverrideDto): Promise<MonitoringOverrideView> {
    const existing = await this.findOverrideOrFail(id);
    this.assertThreshold(this.resolveSignal(existing.signalKey), dto.thresholdNumber ?? undefined);

    const reEnabled = dto.enabled === true && !existing.enabled;
    if (dto.enabled !== undefined) existing.enabled = dto.enabled;
    if (dto.thresholdNumber !== undefined) existing.thresholdNumber = dto.thresholdNumber;
    if (reEnabled) await this.resetAutoTicketWindow(existing.signalKey);
    const saved = await this.overrideRepo.save(existing);
    return this.toOverrideView({ ...saved, client: existing.client });
  }

  async removeOverride(id: string): Promise<void> {
    const existing = await this.findOverrideOrFail(id);
    const wasDisabled = !existing.enabled;
    await this.overrideRepo.remove(existing);
    if (wasDisabled) await this.resetAutoTicketWindow(existing.signalKey);
  }

  /** Reactivar una señal para un cliente no debe ticketear lo ya activo: autoTicketSince = ahora (solo si autoTicket). */
  private async resetAutoTicketWindow(signalKey: string): Promise<void> {
    const rule = await this.ruleRepo.findOne({ where: { signalKey } });
    if (!rule?.autoTicket) return;
    rule.autoTicketSince = new Date();
    await this.ruleRepo.save(rule);
  }

  private toCatalogSignal(
    signal: MonitoringSignal,
    source: CatalogSource,
    rule: MonitoringSignalRule | null,
    overrides: MonitoringSignalClientOverride[],
  ): MonitoringCatalogSignal {
    const isNumber = signal.valueType === 'number';
    return {
      key: signal.key,
      label: signal.label,
      valueType: signal.valueType,
      phrase: signal.phrase ?? null,
      enabled: rule?.enabled ?? true,
      autoTicket: rule?.autoTicket ?? false,
      thresholdNumber: isNumber ? (rule?.thresholdNumber ?? signal.defaultThreshold ?? null) : null,
      ticketTitle: rule?.ticketTitle ?? null,
      ticketDescription: rule?.ticketDescription ?? null,
      defaultTicketTitle: MONITORING_TICKET_DEFAULTS[source].title,
      defaultTicketDescription: MONITORING_TICKET_DEFAULTS[source].description,
      overrides: overrides.map((o) => this.toOverrideView(o)),
    };
  }

  private toOverrideView(o: MonitoringSignalClientOverride): MonitoringOverrideView {
    return {
      id: o.id,
      clientId: o.clientId,
      clientName: o.client?.name ?? '',
      enabled: o.enabled,
      thresholdNumber: o.thresholdNumber,
    };
  }

  private async findOverrideOrFail(id: string): Promise<MonitoringSignalClientOverride> {
    const found = await this.overrideRepo.findOne({ where: { id }, relations: {
      client: true,
    } });
    if (!found) throw new NotFoundException('Excepción no encontrada');
    return found;
  }

  private resolveSignal(signalKey: string): MonitoringSignal {
    const signal = getCatalogSignalOrNull(signalKey);
    if (!signal) throw new BadRequestException(`La señal "${signalKey}" no existe en el catálogo`);
    return signal;
  }

  private assertThreshold(signal: MonitoringSignal, thresholdNumber: number | undefined): void {
    if (thresholdNumber === undefined || thresholdNumber === null) return;
    if (signal.valueType === 'boolean') {
      throw new BadRequestException(`La señal "${signal.key}" es booleana: no admite umbral`);
    }
    if (thresholdNumber < 0) throw new BadRequestException('El umbral no puede ser negativo');
  }

  private emptyToNull(value: string | null): string | null {
    return value?.trim() ? value : null;
  }
}
