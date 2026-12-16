import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OdooTicketLog } from './odoo-ticket-log.entity';
import { TicketLogQueryService } from './ticket-log-query.service';
import { TicketLogController } from './ticket-log.controller';
import { TicketLogService } from './ticket-log.service';

// Registro de tickets que InfraOps abre en Odoo. Lo importan los módulos que crean tickets;
// el controller sirve Admin → Auditoría → Tickets Odoo.
@Module({
  imports: [TypeOrmModule.forFeature([OdooTicketLog])],
  controllers: [TicketLogController],
  providers: [TicketLogService, TicketLogQueryService],
  exports: [TicketLogService],
})
export class TicketLogModule {}
