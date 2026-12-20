import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PrtgProbeClient } from './entities/prtg-probe-client.entity';
import { PrtgMutedSensor } from './entities/prtg-muted-sensor.entity';
import { PrtgProbesService } from './prtg-probes.service';
import { PrtgMutesService } from './prtg-mutes.service';
import { PrtgIntegrationModule } from '../integrations/prtg/prtg-integration.module';
import { PrtgController } from './prtg.controller';

@Module({
  imports: [TypeOrmModule.forFeature([PrtgProbeClient, PrtgMutedSensor]), PrtgIntegrationModule],
  controllers: [PrtgController],
  providers: [PrtgProbesService, PrtgMutesService],
  exports: [PrtgProbesService, PrtgMutesService],
})
export class PrtgModule {}
