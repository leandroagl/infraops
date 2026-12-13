import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Task } from '../tasks/task.entity';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';
import { VeeamModule } from '../integrations/veeam/veeam.module';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { InfradocIntegrationModule } from '../integrations/infradoc/infradoc-integration.module';
import { VmwareIntegrationModule } from '../integrations/vmware/vmware-integration.module';
import { VeeamControlController } from './veeam-control.controller';
import { VeeamControlService } from './veeam-control.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Task, MaintenanceLog, VeeamClientConfig]),
    VeeamModule,
    IntegrationConfigModule,
    InfradocIntegrationModule,
    VmwareIntegrationModule,
  ],
  controllers: [VeeamControlController],
  providers: [VeeamControlService],
})
export class VeeamControlModule {}
