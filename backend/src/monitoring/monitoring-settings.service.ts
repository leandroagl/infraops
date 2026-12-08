import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MonitoringSourceSettings } from './entities/monitoring-source-settings.entity';
import { MonitoringSettingsResponseDto, PatchMonitoringSettingsDto } from './dto/patch-monitoring-settings.dto';
import type { MonitoringSource } from './dto/monitoring-item.dto';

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
    const row = await this.getRow(source);
    if (dto.helpdeskTeamId !== undefined) row.helpdeskTeamId = dto.helpdeskTeamId;
    if (dto.tagIds !== undefined) row.tagIds = dto.tagIds;
    await this.repo.save(row);
    return this.get(source);
  }
}
