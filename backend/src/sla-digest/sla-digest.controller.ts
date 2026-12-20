import { Body, Controller, ForbiddenException, Get, HttpCode, Patch, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuditConfigChangeInterceptor } from '../audit/audit-config-change.interceptor';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user-role.enum';
import { PatchSlaDigestConfigDto } from './dto/patch-sla-digest-config.dto';
import { SlaDigestConfig, isSendNowAvailable } from './sla-digest-schedule';
import { SlaDigestSettingsService } from './sla-digest-settings.service';
import { SlaDigestService } from './sla-digest.service';

type SlaDigestConfigResponse = SlaDigestConfig & { sendNowAvailable: boolean };

@Controller('sla-digest')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@UseInterceptors(AuditConfigChangeInterceptor)
export class SlaDigestController {
  constructor(
    private readonly settings: SlaDigestSettingsService,
    private readonly digest: SlaDigestService,
  ) {}

  @Get('config')
  async getConfig(): Promise<SlaDigestConfigResponse> {
    return { ...(await this.settings.get()), sendNowAvailable: isSendNowAvailable() };
  }

  @Patch('config')
  async patchConfig(@Body() dto: PatchSlaDigestConfigDto): Promise<SlaDigestConfigResponse> {
    return { ...(await this.settings.update(dto)), sendNowAvailable: isSendNowAvailable() };
  }

  /** Prueba manual en desarrollo: no marca el día como enviado. */
  @Post('send-now')
  @HttpCode(200)
  async sendNow(): Promise<{ sent: number; failed: number; mailed: number }> {
    if (!isSendNowAvailable()) throw new ForbiddenException('Solo disponible en desarrollo');
    return this.digest.sendDigests();
  }
}
