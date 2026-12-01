import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ClientInfrastructureDto } from './dto/client-infrastructure.dto';
import { InfrastructureService, UpsAsset } from './infrastructure.service';
import { SecurityLicense } from './infradoc-software.service';

@Controller('infradoc')
@UseGuards(JwtAuthGuard)
export class InfrastructureController {
  constructor(private readonly infrastructureService: InfrastructureService) {}

  @Get('clients/:clientId/infrastructure')
  getClientInfrastructure(
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ): Promise<ClientInfrastructureDto> {
    return this.infrastructureService.getClientInfrastructure(clientId);
  }

  @Get('clients/:clientId/security-licenses')
  getSecurityLicenses(
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ): Promise<SecurityLicense[]> {
    return this.infrastructureService.getSecurityLicenses(clientId);
  }

  @Get('clients/:clientId/ups-assets')
  getUpsAssets(
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ): Promise<UpsAsset[]> {
    return this.infrastructureService.getUpsAssets(clientId);
  }
}
