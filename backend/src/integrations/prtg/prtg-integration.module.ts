import { forwardRef, Module } from '@nestjs/common';
import { IntegrationConfigModule } from '../../integration-config/integration-config.module';
import { PrtgApiService } from './prtg-api.service';

@Module({
  imports: [forwardRef(() => IntegrationConfigModule)],
  providers: [PrtgApiService],
  exports: [PrtgApiService],
})
export class PrtgIntegrationModule {}
