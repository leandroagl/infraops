import { IsArray, IsInt, IsOptional } from 'class-validator';
import type { MonitoringSource } from './monitoring-item.dto';

export class PatchMonitoringSettingsDto {
  @IsOptional() @IsInt()   helpdeskTeamId?: number | null;
  @IsOptional() @IsArray() @IsInt({ each: true }) tagIds?: number[];
}

export class MonitoringSettingsResponseDto {
  source: MonitoringSource;
  helpdeskTeamId: number | null;
  tagIds: number[];
}
