import { BadRequestException, Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user-role.enum';
import { MonitoringSettingsService } from './monitoring-settings.service';
import { PatchMonitoringSettingsDto } from './dto/patch-monitoring-settings.dto';
import { MONITORING_SOURCES } from './monitoring-signals.registry';
import type { MonitoringSource } from './dto/monitoring-item.dto';

@Controller('monitoring/settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class MonitoringSettingsController {
  constructor(private readonly svc: MonitoringSettingsService) {}

  // Antes de ':source': si no, Nest toma "schedules" como fuente.
  @Get('schedules')
  schedules() {
    return this.svc.getSchedules();
  }

  @Get(':source')
  get(@Param('source') source: string) {
    return this.svc.get(this.parseSource(source));
  }

  @Patch(':source')
  patch(@Param('source') source: string, @Body() dto: PatchMonitoringSettingsDto) {
    return this.svc.patch(this.parseSource(source), dto);
  }

  // BACKUP, NETWORK y PRTG; Vencimientos se configura en Admin.
  private parseSource(source: string): MonitoringSource {
    const normalized = source.toUpperCase() as MonitoringSource;
    if (!MONITORING_SOURCES.includes(normalized)) {
      throw new BadRequestException(`Fuente inválida: ${source}. Use backup, network o prtg`);
    }
    if (normalized === 'EXPIRATION') {
      throw new BadRequestException('Vencimientos se configura en Admin');
    }
    return normalized;
  }
}
