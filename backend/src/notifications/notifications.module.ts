import * as https from 'https';
import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationsController } from './notifications.controller';
import { NotificationsConfigController } from './notifications-config.controller';
import { NotificationsService } from './notifications.service';
import { ExpirationTicketsService } from './expiration-tickets.service';
import { ExpirationTicket } from './expiration-ticket.entity';
import { OdooIntegrationModule } from '../integrations/odoo/odoo-integration.module';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { ClientsModule } from '../clients/clients.module';
import { TasksModule } from '../tasks/tasks.module';
import { AppNotificationsModule } from '../app-notifications/app-notifications.module';
import { ExpirationSettingsModule } from '../expiration-settings/expiration-settings.module';

import { TicketLogModule } from '../ticket-log/ticket-log.module';

@Module({
  imports: [
    HttpModule.register({
      httpsAgent: new https.Agent({ rejectUnauthorized: false }),
    }),
    TypeOrmModule.forFeature([ExpirationTicket]),
    OdooIntegrationModule,
    IntegrationConfigModule,
    ClientsModule,
    TasksModule,
    AppNotificationsModule,
    ExpirationSettingsModule,
    TicketLogModule,
  ],
  controllers: [NotificationsController, NotificationsConfigController],
  providers: [NotificationsService, ExpirationTicketsService],
  exports: [ExpirationTicketsService],
})
export class NotificationsModule {}
