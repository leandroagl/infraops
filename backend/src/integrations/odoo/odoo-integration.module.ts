import { Module } from '@nestjs/common';
import { ClientsModule } from '../../clients/clients.module';
import { UsersModule } from '../../users/users.module';
import { TechniciansModule } from '../../technicians/technicians.module';
import { TaskConfigModule } from '../../task-config/task-config.module';
import { IntegrationConfigModule } from '../../integration-config/integration-config.module';
import { OdooSystemRpcService } from './odoo-system-rpc.service';
import { ExpirationSettingsModule } from '../../expiration-settings/expiration-settings.module';
import { OdooService } from './odoo.service';
import { OdooDashboardService } from './odoo-dashboard.service';
import { SlaDigestService } from './sla-digest.service';
import { OdooController } from './odoo.controller';
import { SubscriptionHoursController } from './subscription-hours.controller';
import { ClientServicesController } from './client-services.controller';

@Module({
  imports: [ClientsModule, UsersModule, TechniciansModule, TaskConfigModule, IntegrationConfigModule, ExpirationSettingsModule],
  controllers: [OdooController, SubscriptionHoursController, ClientServicesController],
  providers: [OdooSystemRpcService, OdooService, OdooDashboardService, SlaDigestService],
  exports: [OdooService, OdooDashboardService, OdooSystemRpcService],
})
export class OdooIntegrationModule {}
