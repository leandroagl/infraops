import { Module } from '@nestjs/common';
import { NetworkTicketingService } from './network/network-ticketing.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitoringTicket } from './entities/monitoring-ticket.entity';
import { MonitoringSourceSettings } from './entities/monitoring-source-settings.entity';
import { MonitoringSignalRule } from './entities/monitoring-signal-rule.entity';
import { MonitoringSignalClientOverride } from './entities/monitoring-signal-client-override.entity';
import { MonitoringItemFirstSeen } from './entities/monitoring-item-first-seen.entity';
import { MonitoringSignalRulesService } from './monitoring-signal-rules.service';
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
import { MonitoringSignalRulesController } from './monitoring-signal-rules.controller';
import { MonitoringFirstSeenService } from './monitoring-first-seen.service';
import { MonitoringAutoTicketsCron } from './monitoring-auto-tickets.cron';
import { ExpirationSettingsModule } from '../expiration-settings/expiration-settings.module';

import { TicketLogModule } from '../ticket-log/ticket-log.module';
import { PrtgModule } from '../prtg/prtg.module';
import { PrtgTicketingService } from './prtg/prtg-ticketing.service';
import { PrtgSnapshotStore } from './prtg/prtg-snapshot.store';
import { PrtgLifecycleService } from './prtg/prtg-lifecycle.service';
import { PrtgPollCron } from './prtg/prtg-poll.cron';
import { PrtgIntegrationModule } from '../integrations/prtg/prtg-integration.module';
import { AppNotificationsModule } from '../app-notifications/app-notifications.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([MonitoringTicket, MonitoringSourceSettings,
      MonitoringSignalRule, MonitoringSignalClientOverride, MonitoringItemFirstSeen, Client]),
    BackupsModule,
    UnifiModule,
    NotificationsModule,
    IntegrationConfigModule,
    OdooIntegrationModule,
    ExpirationSettingsModule,
    TicketLogModule,
    PrtgModule,
    PrtgIntegrationModule,
    AppNotificationsModule,
  ],
  controllers: [MonitoringController, MonitoringSettingsController, MonitoringSignalRulesController],
  providers: [MonitoringTicketsService, MonitoringService, MonitoringSettingsService, MonitoringSignalRulesService,
    MonitoringFirstSeenService, MonitoringAutoTicketsCron, PrtgTicketingService,
    PrtgSnapshotStore, PrtgLifecycleService, PrtgPollCron, NetworkTicketingService],
  exports: [MonitoringService, MonitoringTicketsService, MonitoringSettingsService, MonitoringSignalRulesService],
})
export class MonitoringModule {}
