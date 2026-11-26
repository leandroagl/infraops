import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from '../clients/client.entity';
import { OdooIntegrationModule } from '../integrations/odoo/odoo-integration.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [OdooIntegrationModule, TypeOrmModule.forFeature([Client])],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
