import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MonitoringSourceSettings } from './entities/monitoring-source-settings.entity';
import { MonitoringSettingsResponseDto, PatchMonitoringSettingsDto } from './dto/patch-monitoring-settings.dto';
import type { MonitoringSource } from './dto/monitoring-item.dto';
import { MONITORING_AUTO_TICKET_SCHEDULES, ScheduledSource } from './monitoring-schedules';

export interface AutoTicketScheduleDto {
  source: ScheduledSource;
  label: string;
  /** Última corrida (sincronización de first-seen) de la fuente; null si todavía no corrió. */
  lastSyncedAt: string | null;
}

@Injectable()
export class MonitoringSettingsService {
  constructor(
    @InjectRepository(MonitoringSourceSettings)
    private readonly repo: Repository<MonitoringSourceSettings>,
  ) {}

  private async getRow(source: MonitoringSource): Promise<MonitoringSourceSettings> {
    const row = await this.repo.findOne({ where: { source } });
    if (row) return row;
    const fresh = new MonitoringSourceSettings();
    fresh.source = source;
    return fresh;
  }

  async get(source: MonitoringSource): Promise<MonitoringSettingsResponseDto> {
    const row = await this.getRow(source);
    return { source, helpdeskTeamId: row.helpdeskTeamId ?? null, tagIds: row.tagIds ?? [] };
  }

  async patch(source: MonitoringSource, dto: PatchMonitoringSettingsDto): Promise<MonitoringSettingsResponseDto> {
    // upsert solo de las columnas enviadas: no pisa lastSyncedAt del first-seen.
    const values: Partial<MonitoringSourceSettings> = { source };
    if (dto.helpdeskTeamId !== undefined) values.helpdeskTeamId = dto.helpdeskTeamId;
    if (dto.tagIds !== undefined) values.tagIds = dto.tagIds;
    await this.repo.upsert(values, ['source']);
    return this.get(source);
  }

  /** Horarios de los tickets automáticos (solo lectura, para Admin → Monitoreo). */
  async getSchedules(): Promise<AutoTicketScheduleDto[]> {
    const sources = Object.keys(MONITORING_AUTO_TICKET_SCHEDULES) as ScheduledSource[];
    return Promise.all(sources.map(async (source) => {
      const row = await this.repo.findOne({ where: { source } });
      return {
        source,
        label: MONITORING_AUTO_TICKET_SCHEDULES[source].label,
        lastSyncedAt: row?.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
      };
    }));
  }
}
