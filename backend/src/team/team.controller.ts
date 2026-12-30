import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/user-role.enum';
import { TeamMonthDto } from './dto/team-month.dto';
import { TeamSheet, TeamTechnician } from './team-sheet.types';
import { TeamService } from './team.service';

// Equipo: ficha mensual del técnico para la devolución. Los técnicos no la ven.
@Controller('team')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.TL, UserRole.COORDINATOR)
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Get('technicians')
  technicians(@Query() month: TeamMonthDto): Promise<TeamTechnician[]> {
    return this.teamService.technicians(month);
  }

  @Get('technicians/:id/sheet')
  sheet(@Param('id', ParseUUIDPipe) id: string, @Query() month: TeamMonthDto): Promise<TeamSheet> {
    return this.teamService.sheet(id, month);
  }
}
