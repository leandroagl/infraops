import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OdooIntegrationModule } from '../integrations/odoo/odoo-integration.module';
import { SlaDigestSettings } from './sla-digest-settings.entity';
import { SlaDigestSettingsService } from './sla-digest-settings.service';

@Module({
  imports: [TypeOrmModule.forFeature([SlaDigestSettings]), OdooIntegrationModule],
  providers: [SlaDigestSettingsService],
})
export class SlaDigestModule {}
