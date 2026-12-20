import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OdooSystemRpcService } from '../integrations/odoo/odoo-system-rpc.service';
import { SlaDigestSettings } from './sla-digest-settings.entity';
import { SlaDigestConfig } from './sla-digest-schedule';

const SETTINGS_ID = 1;

/** Equipos que el resumen incluye por defecto (nombre normalizado contiene alguno). */
const DEFAULT_TEAM_KEYWORDS = ['soporte', 'mantenimiento', 'laboratorio'];

export type SlaDigestConfigPatch = Partial<Pick<SlaDigestConfig, 'enabled' | 'sendTime' | 'weekdays' | 'teamIds'>>;

const normalize = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function toConfig(row: SlaDigestSettings): SlaDigestConfig {
  return {
    enabled: row.enabled,
    sendTime: row.sendTime,
    weekdays: row.weekdays ?? [],
    teamIds: row.teamIds ?? [],
    lastSentOn: row.lastSentOn,
  };
}

@Injectable()
export class SlaDigestSettingsService {
  private readonly logger = new Logger(SlaDigestSettingsService.name);

  constructor(
    @InjectRepository(SlaDigestSettings) private readonly repo: Repository<SlaDigestSettings>,
    private readonly systemRpc: OdooSystemRpcService,
  ) {}

  async get(): Promise<SlaDigestConfig> {
    return toConfig(await this.loadRow());
  }

  async update(patch: SlaDigestConfigPatch): Promise<SlaDigestConfig> {
    const row = await this.loadRow();
    if (patch.enabled !== undefined) row.enabled = patch.enabled;
    if (patch.sendTime !== undefined) row.sendTime = patch.sendTime;
    if (patch.weekdays !== undefined) row.weekdays = [...patch.weekdays].sort((a, b) => a - b);
    if (patch.teamIds !== undefined) {
      row.teamIds = patch.teamIds;
      row.teamsInitialized = true;
    }
    return toConfig(await this.repo.save(row));
  }

  async markSent(dateKey: string): Promise<void> {
    const row = await this.loadRow();
    row.lastSentOn = dateKey;
    await this.repo.save(row);
  }

  /** Fila única (la crea la migración); la primera vez carga los equipos por defecto desde Odoo. */
  private async loadRow(): Promise<SlaDigestSettings> {
    const row = (await this.repo.findOneBy({ id: SETTINGS_ID })) ?? this.repo.create({ id: SETTINGS_ID });
    if (row.teamsInitialized) return row;
    try {
      const teams = await this.systemRpc.callKw<Array<{ id: number; name: string }>>(
        'helpdesk.team', 'search_read', [[]], { fields: ['id', 'name'] },
      );
      row.teamIds = teams
        .filter(t => DEFAULT_TEAM_KEYWORDS.some(k => normalize(t.name).includes(k)))
        .map(t => t.id);
      row.teamsInitialized = true;
      return await this.repo.save(row);
    } catch (err) {
      this.logger.warn(`Resumen SLA: no se pudieron leer los equipos de Odoo — ${(err as Error).message}`);
      return { ...row, teamIds: row.teamIds ?? [] };
    }
  }
}
