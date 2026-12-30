import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/user-role.enum';
import { AuditAction, AuditResult } from './audit-action.enum';
import { AuditListResult, AuditQueryService, SuspiciousIp } from './audit-query.service';
import { AuditService } from './audit.service';
import { getClientIp } from './client-ip';
import { AuditFiltersDto, AuditListQueryDto } from './dto/audit-filters.dto';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

@Controller('audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AuditController {
  constructor(
    private readonly query: AuditQueryService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list(@Query() q: AuditListQueryDto): Promise<AuditListResult> {
    return this.query.list(q);
  }

  @Get('suspicious-ips')
  suspiciousIps(): Promise<SuspiciousIp[]> {
    return this.query.suspiciousIps();
  }

  @Get('export.csv')
  async exportCsv(@Query() f: AuditFiltersDto, @Res() res: Response): Promise<void> {
    const csv = await this.query.exportCsv(f);
    const today = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="auditoria-${today}.csv"`);
    res.send(csv);
  }

  @Delete()
  async purge(
    @Query('before') before: string | undefined,
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
  ): Promise<{ deleted: number }> {
    if (!before || !ISO_DATE.test(before) || Number.isNaN(Date.parse(before))) {
      throw new BadRequestException('Indicá la fecha "before" en formato YYYY-MM-DD');
    }
    const deleted = await this.query.purge(before);
    // La purga misma queda registrada (después del DELETE, así no se borra).
    this.audit.log({
      userId: user.sub,
      email: user.email,
      action: AuditAction.AUDIT_PURGED,
      result: AuditResult.OK,
      ip: getClientIp(req),
      detail: { before, deleted },
    });
    return { deleted };
  }
}
