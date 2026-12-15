import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ExpirationTicketsService } from './expiration-tickets.service';
import { ExpirationDetailDto } from './dto/expiration-item.dto';

// La lista de vencimientos (GET /notifications/expirations) se retiró: se lee desde Monitoreo (fuente EXPIRATION).
@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly expirationTicketsService: ExpirationTicketsService) {}

  @Get('expiration-tickets/by-task/:taskId')
  getExpirationByTaskId(@Param('taskId') taskId: string): Promise<ExpirationDetailDto | null> {
    return this.expirationTicketsService.getExpirationByTaskId(taskId);
  }
}
