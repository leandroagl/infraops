import { Module } from '@nestjs/common';
import { OdooIntegrationModule } from '../integrations/odoo/odoo-integration.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [OdooIntegrationModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
