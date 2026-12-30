import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/user-role.enum';
import { DevCycleGuard } from './dev-cycle.guard';
import { DevCycleService } from './dev-cycle.service';
import type { DevCycleResultDto } from './dev-cycle.service';

/** Solo desarrollo (ver DevCycleGuard). Sin parámetros: siempre sobre el mes en curso (y el anterior al limpiar). */
@Controller('schedules/dev')
@UseGuards(DevCycleGuard, JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class DevCycleController {
  constructor(private readonly devCycle: DevCycleService) {}

  @Get()
  getAvailability(): { available: true } {
    return { available: true };
  }

  @Post('reset')
  @HttpCode(200)
  reset(): Promise<DevCycleResultDto> {
    return this.devCycle.resetCycle();
  }

  @Post('previous-month')
  @HttpCode(200)
  moveToPreviousMonth(): Promise<DevCycleResultDto> {
    return this.devCycle.moveToPreviousMonth();
  }
}
