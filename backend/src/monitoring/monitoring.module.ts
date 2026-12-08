import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitoringTicket } from './entities/monitoring-ticket.entity';
import { Client } from '../clients/client.entity';
import { BackupsModule } from '../backups/backups.module';
import { UnifiModule } from '../unifi/unifi.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { MonitoringTicketsService } from './monitoring-tickets.service';
import { MonitoringService } from './monitoring.service';
import { MonitoringController } from './monitoring.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([MonitoringTicket, Client]),
    BackupsModule,
    UnifiModule,
    NotificationsModule,
    IntegrationConfigModule,
  ],
  controllers: [MonitoringController],
  providers: [MonitoringTicketsService, MonitoringService],
  exports: [MonitoringService, MonitoringTicketsService],
})
export class MonitoringModule {}
