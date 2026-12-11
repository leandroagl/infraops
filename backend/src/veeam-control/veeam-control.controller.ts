import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/user-role.enum';
import { VeeamControlService } from './veeam-control.service';
import { VeeamControlDto } from './veeam-control.types';

@Controller('tasks/:taskId/veeam-control')
@UseGuards(JwtAuthGuard, RolesGuard)
export class VeeamControlController {
  constructor(private readonly service: VeeamControlService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN, UserRole.COORDINATOR)
  get(@Param('taskId', ParseUUIDPipe) taskId: string): Promise<VeeamControlDto> {
    return this.service.getForTask(taskId);
  }
}
