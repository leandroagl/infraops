import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user-role.enum';
import {
  CreateMonitoringOverrideDto,
  UpdateMonitoringOverrideDto,
  UpsertMonitoringRuleDto,
} from './dto/monitoring-signal-rules.dto';
import {
  MonitoringCatalogSignal,
  MonitoringOverrideView,
  MonitoringSignalRulesService,
} from './monitoring-signal-rules.service';
import type { CatalogSource } from './monitoring-signals.registry';

@Controller('monitoring/signal-rules')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class MonitoringSignalRulesController {
  constructor(private readonly svc: MonitoringSignalRulesService) {}

  @Get('catalog/:source')
  getCatalog(@Param('source') source: string): Promise<MonitoringCatalogSignal[]> {
    return this.svc.getCatalog(this.parseSource(source));
  }

  @Patch('overrides/:id')
  updateOverride(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMonitoringOverrideDto): Promise<MonitoringOverrideView> {
    return this.svc.updateOverride(id, dto);
  }

  @Delete('overrides/:id')
  removeOverride(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.svc.removeOverride(id);
  }

  @Put(':signalKey')
  upsertRule(@Param('signalKey') signalKey: string, @Body() dto: UpsertMonitoringRuleDto): Promise<MonitoringCatalogSignal> {
    return this.svc.upsertRule(signalKey, dto);
  }

  @Post(':signalKey/overrides')
  createOverride(
    @Param('signalKey') signalKey: string,
    @Body() dto: CreateMonitoringOverrideDto,
  ): Promise<MonitoringOverrideView> {
    return this.svc.createOverride(signalKey, dto);
  }

  private parseSource(source: string): CatalogSource {
    const normalized = source.toUpperCase();
    if (normalized !== 'BACKUP' && normalized !== 'NETWORK' && normalized !== 'PRTG') {
      throw new BadRequestException(`Fuente inválida: ${source}. Use backup, network o prtg`);
    }
    return normalized;
  }
}
