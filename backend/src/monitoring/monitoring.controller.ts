import { BadRequestException, Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user-role.enum';
import { MonitoringService } from './monitoring.service';
import type { MonitoringSource, MonitoringSourceResultDto } from './dto/monitoring-item.dto';

const SOURCES: MonitoringSource[] = ['BACKUP', 'NETWORK', 'EXPIRATION'];

@Controller('monitoring')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN, UserRole.COORDINATOR)
export class MonitoringController {
  constructor(private readonly svc: MonitoringService) {}

  @Get('sources/:source')
  getSource(@Param('source') source: string): Promise<MonitoringSourceResultDto> {
    const normalized = source.toUpperCase() as MonitoringSource;
    if (!SOURCES.includes(normalized)) {
      throw new BadRequestException(`Fuente inválida: ${source}. Use backup, network o expiration`);
    }
    return this.svc.getSource(normalized);
  }
}
