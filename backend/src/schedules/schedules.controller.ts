import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user-role.enum';
import { UpsertClientScheduleDto } from './dto/upsert-client-schedule.dto';
import { SaveRotationConfigDto } from './dto/save-rotation-config.dto';
import { GenerateMonthDto } from './dto/generate-month.dto';
import { ClientSchedule } from './client-schedule.entity';
import { RotationConfig } from './rotation-config.entity';
import { SchedulesService } from './schedules.service';
import type { GenerationStatusDto, VeeamGapsDto } from './schedules.service';

@Controller('schedules')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.TL)
export class SchedulesController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Get()
  findAll(): Promise<ClientSchedule[]> {
    return this.schedulesService.findAll();
  }

  @Get('rotation')
  getRotationConfig(): Promise<RotationConfig> {
    return this.schedulesService.getRotationConfig();
  }

  @Put('rotation')
  saveRotationConfig(@Body() dto: SaveRotationConfigDto): Promise<RotationConfig> {
    return this.schedulesService.saveRotationConfig(dto);
  }

  @Get('rotation/preview')
  previewRotation() {
    return this.schedulesService.previewRotation();
  }

  @Get('preview')
  getMonthlyPreview(
    @Query('year') year: string,
    @Query('month') month: string,
  ) {
    const y = Number(year);
    const m = Number(month);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
      throw new BadRequestException('year y month deben ser enteros (month 1-12)');
    }
    return this.schedulesService.getMonthlyPreview(y, m);
  }

  @Get('veeam-gaps')
  getVeeamGaps(@Query('month') month: string): Promise<VeeamGapsDto> {
    const m = Number(month);
    if (!Number.isInteger(m) || m < 1 || m > 12) throw new BadRequestException('month debe ser un entero 1-12');
    return this.schedulesService.getVeeamGaps(m);
  }

  // En segundo plano: el avance se consulta en GET /schedules/generation.
  @Post('generate')
  @HttpCode(202)
  generateMonth(@Body() dto: GenerateMonthDto, @CurrentUser() user: JwtPayload): GenerationStatusDto {
    return this.schedulesService.startGeneration(dto.year, dto.month, user.sub);
  }

  @Get('generation')
  getGenerationStatus(): { status: GenerationStatusDto | null } {
    return { status: this.schedulesService.getGenerationStatus() };
  }

  @Put(':clientId')
  upsert(
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: UpsertClientScheduleDto,
  ): Promise<ClientSchedule> {
    return this.schedulesService.upsert(clientId, dto);
  }
}
