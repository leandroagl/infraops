import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user-role.enum';
import { ExpirationTicketsService } from './expiration-tickets.service';
import { ExpirationTypeConfigEntryDto } from './dto/expiration-type-config-entry.dto';
import { UrgentBacklogPreviewDto, UrgentBacklogResultDto } from './dto/expiration-item.dto';
import { ExpirationType } from './dto/expiration-item.dto';
import {
  ExpirationSettingsService, ExpirationTypeSettingsView,
} from '../expiration-settings/expiration-settings.service';

@Controller('notifications/config')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class NotificationsConfigController {
  constructor(
    private readonly expirationTicketsService: ExpirationTicketsService,
    private readonly expirationSettings: ExpirationSettingsService,
  ) {}

  @Get()
  getAll(): Promise<ExpirationTypeSettingsView[]> {
    return this.expirationSettings.getAll();
  }

  /** El service valida el tipo (400 si no es uno de los 4). */
  @Patch(':type')
  patch(
    @Param('type') type: string,
    @Body() dto: ExpirationTypeConfigEntryDto,
  ): Promise<ExpirationTypeSettingsView> {
    return this.expirationSettings.save(type as ExpirationType, {
      enabled: dto.enabled,
      helpdeskTeamId: dto.helpdeskTeamId ?? null,
      daysAhead: dto.daysAhead,
      tagIds: dto.tagIds,
      taskName: dto.taskName ?? null,
      ticketDescription: dto.ticketDescription ?? null,
      timesheetDescription: dto.timesheetDescription ?? null,
      defaultTimeMinutes: dto.defaultTimeMinutes ?? null,
    });
  }

  @Get('urgent-preview')
  urgentPreview(
    @Query('minDays') minDays?: string,
    @Query('maxDays') maxDays?: string,
  ): Promise<UrgentBacklogPreviewDto> {
    return this.expirationTicketsService.getUrgentBacklogPreview(
      this.parseDays(minDays, 0), this.parseDays(maxDays, 17),
    );
  }

  @Post('urgent-tickets')
  createUrgentTickets(
    @Query('minDays') minDays?: string,
    @Query('maxDays') maxDays?: string,
  ): Promise<UrgentBacklogResultDto> {
    return this.expirationTicketsService.createUrgentBacklogTickets(
      this.parseDays(minDays, 0), this.parseDays(maxDays, 17),
    );
  }

  private parseDays(value: string | undefined, fallback: number): number {
    const parsed = value !== undefined ? parseInt(value, 10) : NaN;
    return isNaN(parsed) ? fallback : parsed;
  }
}
