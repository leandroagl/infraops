import { Body, Controller, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/user-role.enum';
import { DocStartDto } from './dto/doc-start.dto';
import { DocStartResult, MaintenanceLogsService } from './maintenance-logs.service';

// Al abrir la tarea, el drawer informa qué faltaba en la ficha de InfraDoc.
@Controller('tasks/:taskId/doc-start')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DocStartController {
  constructor(private readonly maintenanceLogsService: MaintenanceLogsService) {}

  @Put()
  @Roles(UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN)
  record(@Param('taskId', ParseUUIDPipe) taskId: string, @Body() dto: DocStartDto): Promise<DocStartResult> {
    return this.maintenanceLogsService.recordDocStart(taskId, dto);
  }
}
