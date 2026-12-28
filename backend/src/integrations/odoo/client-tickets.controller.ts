import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ClientTicketsService } from './client-tickets.service';
import { ClientTicketsDto } from './dto/client-tickets.dto';

@Controller('clients/:clientId/odoo-tickets')
@UseGuards(JwtAuthGuard)
export class ClientTicketsController {
  constructor(private readonly clientTickets: ClientTicketsService) {}

  @Get()
  getAll(@Param('clientId', ParseUUIDPipe) clientId: string): Promise<ClientTicketsDto> {
    return this.clientTickets.getClientTickets(clientId);
  }
}
