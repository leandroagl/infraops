import { Controller, Get, UseGuards } from '@nestjs/common';
import { DisplayAllowed } from '../auth/decorators/display-allowed.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DashboardService } from './dashboard.service';
import { DashboardStatsDto } from './dto/dashboard-stats.dto';

@Controller('dashboard')
@UseGuards(JwtAuthGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @DisplayAllowed()
  @Get('stats')
  getStats(): Promise<DashboardStatsDto> {
    return this.dashboardService.getStats();
  }
}
