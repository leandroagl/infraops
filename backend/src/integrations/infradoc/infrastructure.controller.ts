import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ClientInfrastructureDto } from './dto/client-infrastructure.dto';
import { InfrastructureService, UpsAsset } from './infrastructure.service';
import { SecurityLicense } from './infradoc-software.service';
import { ServerDocService } from './server-doc/server-doc.service';
import { AccessProbeDto, AccessProbeService, NasProbeDto, RouterProbeDto } from './server-doc/access-probe.service';
import { ServerDocDto } from './server-doc/server-doc.types';
import { RouterDocDto, RouterDocService } from './router-doc/router-doc.service';
import { NasDocService } from './nas-doc/nas-doc.service';
import { NasDocDto } from './nas-doc/nas-doc.types';

@Controller('infradoc')
@UseGuards(JwtAuthGuard)
export class InfrastructureController {
  constructor(
    private readonly infrastructureService: InfrastructureService,
    private readonly serverDocService: ServerDocService,
    private readonly accessProbeService: AccessProbeService,
    private readonly routerDocService: RouterDocService,
    private readonly nasDocService: NasDocService,
  ) {}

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

  @Get('clients/:clientId/server-doc')
  getServerDoc(
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ): Promise<ServerDocDto[]> {
    return this.serverDocService.getForClient(clientId);
  }

  @Get('clients/:clientId/router-doc')
  getRouterDoc(
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ): Promise<RouterDocDto> {
    return this.routerDocService.getForClient(clientId);
  }

  @Get('clients/:clientId/nas-doc')
  getNasDoc(
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ): Promise<NasDocDto[]> {
    return this.nasDocService.getForClient(clientId);
  }

  // Recibe solo el id: las URLs se leen de InfraDoc en el backend (sin proxy abierto).
  @Post('assets/:assetId/probe-access')
  @HttpCode(200)
  probeAccess(
    @Param('assetId', ParseIntPipe) assetId: number,
  ): Promise<AccessProbeDto[]> {
    return this.accessProbeService.probeAsset(assetId);
  }

  // Igual que probe-access: solo el id, la URL (CNAME) se lee de InfraDoc.
  @Post('assets/:assetId/probe-router-access')
  @HttpCode(200)
  probeRouterAccess(
    @Param('assetId', ParseIntPipe) assetId: number,
  ): Promise<RouterProbeDto> {
    return this.accessProbeService.probeRouterAsset(assetId);
  }

  // Igual que probe-access: solo el id, la URL del NAS se lee de InfraDoc.
  @Post('assets/:assetId/probe-nas-access')
  @HttpCode(200)
  probeNasAccess(
    @Param('assetId', ParseIntPipe) assetId: number,
  ): Promise<NasProbeDto> {
    return this.accessProbeService.probeNasAsset(assetId);
  }
}
