import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user-role.enum';
import { ExpirationTypeConfigEntryDto } from './dto/expiration-type-config-entry.dto';
import { ExpirationType } from './dto/expiration-item.dto';
import {
  ExpirationSettingsService, ExpirationTypeSettingsView,
} from '../expiration-settings/expiration-settings.service';

@Controller('notifications/config')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class NotificationsConfigController {
  constructor(private readonly expirationSettings: ExpirationSettingsService) {}

  @Get()
  getAll(): Promise<ExpirationTypeSettingsView[]> {
    return this.expirationSettings.getAll();
  }

  /** El service valida el tipo (400 si no es uno de EXPIRATION_TYPES). */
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
}
