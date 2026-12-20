import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OdooIntegrationModule } from '../integrations/odoo/odoo-integration.module';
import { SlaDigestSettings } from './sla-digest-settings.entity';
import { SlaDigestSettingsService } from './sla-digest-settings.service';
import { SlaDigestService } from './sla-digest.service';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';

@Module({
  imports: [TypeOrmModule.forFeature([SlaDigestSettings]), OdooIntegrationModule, IntegrationConfigModule],
  providers: [SlaDigestSettingsService, SlaDigestService],
})
export class SlaDigestModule {}
