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
import { OdooController } from './odoo.controller';
import { SubscriptionHoursController } from './subscription-hours.controller';
import { ClientServicesController } from './client-services.controller';
import { ClientTicketsController } from './client-tickets.controller';
import { ClientTicketsService } from './client-tickets.service';

@Module({
  imports: [ClientsModule, UsersModule, TechniciansModule, TaskConfigModule, IntegrationConfigModule, ExpirationSettingsModule],
  controllers: [OdooController, SubscriptionHoursController, ClientServicesController, ClientTicketsController],
  providers: [OdooSystemRpcService, OdooService, OdooDashboardService, ClientTicketsService],
  exports: [OdooService, OdooDashboardService, OdooSystemRpcService],
})
export class OdooIntegrationModule {}
