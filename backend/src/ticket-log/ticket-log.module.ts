import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OdooTicketLog } from './odoo-ticket-log.entity';
import { TicketLogService } from './ticket-log.service';

// Registro de tickets que InfraOps abre en Odoo. Lo importan los módulos que crean tickets.
@Module({
  imports: [TypeOrmModule.forFeature([OdooTicketLog])],
  providers: [TicketLogService],
  exports: [TicketLogService],
})
export class TicketLogModule {}
