import * as https from 'https';
import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ClientsModule } from '../../clients/clients.module';
import { IntegrationConfigModule } from '../../integration-config/integration-config.module';
import { TaskConfigModule } from '../../task-config/task-config.module';
import { InfradocAssetsService } from './infradoc-assets.service';
import { InfradocSoftwareService } from './infradoc-software.service';
import { InfrastructureController } from './infrastructure.controller';
import { InfrastructureService } from './infrastructure.service';
import { ServerDocService } from './server-doc/server-doc.service';
import { NasDocService } from './nas-doc/nas-doc.service';
import { AccessProbeService } from './server-doc/access-probe.service';
import { RouterDocService } from './router-doc/router-doc.service';

@Module({
  imports: [
    HttpModule.register({ httpsAgent: new https.Agent({ rejectUnauthorized: false }) }),
    ClientsModule,
    IntegrationConfigModule,
    TaskConfigModule,
  ],
  controllers: [InfrastructureController],
  providers: [InfrastructureService, InfradocAssetsService, InfradocSoftwareService, ServerDocService, AccessProbeService, RouterDocService, NasDocService],
  exports: [InfrastructureService, InfradocSoftwareService, InfradocAssetsService],
})
export class InfradocIntegrationModule {}
