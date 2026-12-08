import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitoringTicket } from './entities/monitoring-ticket.entity';
import { MonitoringSourceSettings } from './entities/monitoring-source-settings.entity';
import { Client } from '../clients/client.entity';
import { BackupsModule } from '../backups/backups.module';
import { UnifiModule } from '../unifi/unifi.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OdooIntegrationModule } from '../integrations/odoo/odoo-integration.module';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { MonitoringTicketsService } from './monitoring-tickets.service';
import { MonitoringService } from './monitoring.service';
import { MonitoringController } from './monitoring.controller';
import { MonitoringSettingsService } from './monitoring-settings.service';
import { MonitoringSettingsController } from './monitoring-settings.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([MonitoringTicket, MonitoringSourceSettings, Client]),
    BackupsModule,
    UnifiModule,
    NotificationsModule,
    IntegrationConfigModule,
    OdooIntegrationModule,
  ],
  controllers: [MonitoringController, MonitoringSettingsController],
  providers: [MonitoringTicketsService, MonitoringService, MonitoringSettingsService],
  exports: [MonitoringService, MonitoringTicketsService, MonitoringSettingsService],
})
export class MonitoringModule {}
