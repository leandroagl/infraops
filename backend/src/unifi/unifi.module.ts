import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UnifiSiteConfig } from './entities/unifi-site-config.entity';
import { UnifiTicket } from './entities/unifi-ticket.entity';
import { UnifiSitesService } from './unifi-sites.service';
import { UnifiSitesController } from './unifi-sites.controller';
import { UnifiAlertsService } from './unifi-alerts.service';
import { UnifiTicketLifecycleService } from './unifi-ticket-lifecycle.service';
import { UnifiModule as UnifiIntegrationModule } from '../integrations/unifi/unifi.module';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { OdooIntegrationModule } from '../integrations/odoo/odoo-integration.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([UnifiSiteConfig, UnifiTicket]),
    UnifiIntegrationModule,
    IntegrationConfigModule,
    OdooIntegrationModule,
  ],
  controllers: [UnifiSitesController],
  providers: [UnifiSitesService, UnifiAlertsService, UnifiTicketLifecycleService],
  exports: [UnifiSitesService, UnifiAlertsService, UnifiTicketLifecycleService],
})
export class UnifiModule {}
