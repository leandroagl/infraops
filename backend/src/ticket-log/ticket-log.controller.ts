import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/user-role.enum';
import { TicketLogFiltersDto, TicketLogListQueryDto } from './dto/ticket-log-filters.dto';
import { TicketLogListResult, TicketLogOpener, TicketLogQueryService } from './ticket-log-query.service';

// Admin → Auditoría → Tickets Odoo. Lo ven también TL y Coordinación (no la tab Accesos).
@Controller('ticket-log')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.TL, UserRole.COORDINATOR)
export class TicketLogController {
  constructor(private readonly query: TicketLogQueryService) {}

  @Get()
  list(@Query() q: TicketLogListQueryDto): Promise<TicketLogListResult> {
    return this.query.list(q);
  }

  @Get('openers')
  openers(): Promise<TicketLogOpener[]> {
    return this.query.openers();
  }

  @Get('export.csv')
  async exportCsv(@Query() f: TicketLogFiltersDto, @Res() res: Response): Promise<void> {
    const csv = await this.query.exportCsv(f);
    const today = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="tickets-odoo-${today}.csv"`);
    res.send(csv);
  }
}
