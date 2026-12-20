import { Controller, HttpCode, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { UserRole } from '../../users/user-role.enum';
import { VmwareHealthResult } from './dto/vmware-health-result.dto';
import { VmwareService } from './vmware.service';

@Controller('integrations/vmware')
@UseGuards(JwtAuthGuard, RolesGuard)
export class VmwareController {
  constructor(private readonly vmwareService: VmwareService) {}

  // Recibe solo el id del asset: la URL del ESXi se lee de InfraDoc. Nunca un host del cliente,
  // porque el control se conecta con la credencial global de VMware.
  @Post('assets/:assetId/health-check')
  @HttpCode(200)
  @Roles(UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN)
  healthCheck(@Param('assetId', ParseIntPipe) assetId: number): Promise<VmwareHealthResult> {
    return this.vmwareService.runHealthCheckForAsset(assetId);
  }
}
