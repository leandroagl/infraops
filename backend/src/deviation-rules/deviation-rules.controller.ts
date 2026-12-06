import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user-role.enum';
import { AvailableDeviationSignal, DeviationRulesService } from './deviation-rules.service';

@Controller('deviation-rules')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class DeviationRulesController {
  constructor(private readonly deviationRulesService: DeviationRulesService) {}

  @Get('signals')
  getAvailableSignals(): AvailableDeviationSignal[] {
    return this.deviationRulesService.getAvailableSignals();
  }
}
