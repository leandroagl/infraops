import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import type { NetworkTicketResult } from './network/network-ticketing.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user-role.enum';
import { MonitoringService } from './monitoring.service';
import { CreateMonitoringTicketDto } from './dto/create-monitoring-ticket.dto';
import { MutePrtgSensorDto } from '../prtg/dto/prtg.dto';
import { MONITORING_SOURCES } from './monitoring-signals.registry';
import type { BackupSnapshotResultDto, MonitoringSource, MonitoringSourceResultDto } from './dto/monitoring-item.dto';

@Controller('monitoring')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN, UserRole.COORDINATOR)
export class MonitoringController {
  constructor(private readonly svc: MonitoringService) {}

  // Backups en dos etapas: snapshot instantáneo + lectura en vivo cliente por cliente.
  // Rutas literales antes de 'sources/:source'.
  @Get('sources/backup/snapshot')
  getBackupSnapshot(): Promise<BackupSnapshotResultDto> {
    return this.svc.getBackupSnapshot();
  }

  @Get('sources/backup/clients/:clientId')
  getBackupClient(@Param('clientId', ParseUUIDPipe) clientId: string): Promise<MonitoringSourceResultDto> {
    return this.svc.getBackupClient(clientId);
  }

  @Get('sources/:source')
  getSource(@Param('source') source: string): Promise<MonitoringSourceResultDto> {
    const normalized = source.toUpperCase() as MonitoringSource;
    if (!MONITORING_SOURCES.includes(normalized)) {
      throw new BadRequestException(`Fuente inválida: ${source}. Use backup, network, expiration o prtg`);
    }
    return this.svc.getSource(normalized);
  }

  // itemId va en el body: contiene ':' y no es seguro como segmento de ruta.
  @Post('tickets')
  createTicket(
    @Body() dto: CreateMonitoringTicketDto, @CurrentUser() user: JwtPayload,
  ): Promise<NetworkTicketResult> {
    return this.svc.createTicket(dto.itemId, user.sub);
  }

  /** Silenciar un sensor desde el drawer de Monitoreo (mismo permiso que en Admin → PRTG). */
  @Post('prtg/mutes')
  @Roles(UserRole.ADMIN, UserRole.TL)
  mutePrtgSensor(@Body() dto: MutePrtgSensorDto, @CurrentUser() user: JwtPayload): Promise<void> {
    return this.svc.mutePrtgSensor(dto, user.sub);
  }
}
