import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/auth.types';
import { UserRole } from '../users/user-role.enum';
import { PrtgProbesService } from './prtg-probes.service';
import { PrtgMutesService } from './prtg-mutes.service';
import { CreatePrtgProbeDto, MutePrtgSensorDto, UpdatePrtgProbeDto } from './dto/prtg.dto';

@Controller('prtg')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PrtgController {
  constructor(
    private readonly probes: PrtgProbesService,
    private readonly mutes: PrtgMutesService,
  ) {}

  @Get('probes/available')
  @Roles(UserRole.ADMIN)
  availableProbes() {
    return this.probes.getAvailableProbes();
  }

  @Get('probes')
  @Roles(UserRole.ADMIN, UserRole.TL)
  findProbes() {
    return this.probes.findAll();
  }

  @Post('probes')
  @Roles(UserRole.ADMIN)
  createProbe(@Body() dto: CreatePrtgProbeDto) {
    return this.probes.create(dto);
  }

  @Patch('probes/:id')
  @Roles(UserRole.ADMIN)
  updateProbe(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePrtgProbeDto) {
    return this.probes.update(id, dto);
  }

  @Delete('probes/:id')
  @Roles(UserRole.ADMIN)
  @HttpCode(204)
  removeProbe(@Param('id', ParseUUIDPipe) id: string) {
    return this.probes.remove(id);
  }

  @Get('mutes')
  @Roles(UserRole.ADMIN, UserRole.TL)
  findMutes() {
    return this.mutes.findAll();
  }

  @Post('mutes')
  @Roles(UserRole.ADMIN, UserRole.TL)
  mute(@Body() dto: MutePrtgSensorDto, @CurrentUser() user: JwtPayload) {
    return this.mutes.mute(dto.sensorObjid, dto.sensorName, dto.deviceName, dto.reason, user.sub);
  }

  @Delete('mutes/:sensorObjid')
  @Roles(UserRole.ADMIN, UserRole.TL)
  @HttpCode(204)
  unmute(@Param('sensorObjid', ParseIntPipe) sensorObjid: number) {
    return this.mutes.unmute(sensorObjid);
  }
}
