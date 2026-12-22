import { Body, Controller, Delete, Get, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { TaskType } from '../tasks/task-type.enum';
import { UserRole } from '../users/user-role.enum';
import {
  AvailableDeviationSignal,
  DeviationCatalogGroup,
  DeviationCatalogSignal,
  DeviationOverrideView,
  DeviationRulesService,
} from './deviation-rules.service';
import { CreateDeviationOverrideDto } from './dto/create-deviation-override.dto';
import { UpdateDeviationOverrideDto } from './dto/update-deviation-override.dto';
import { UpdateDeviationTypeTagsDto } from './dto/update-deviation-type-tags.dto';
import { UpsertDeviationRuleDto } from './dto/upsert-deviation-rule.dto';

const taskTypePipe = new ParseEnumPipe(TaskType);

@Controller('deviation-rules')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class DeviationRulesController {
  constructor(private readonly deviationRulesService: DeviationRulesService) {}

  @Get('signals')
  getAvailableSignals(): AvailableDeviationSignal[] {
    return this.deviationRulesService.getAvailableSignals();
  }

  @Get('catalog')
  getCatalog(): Promise<DeviationCatalogGroup[]> {
    return this.deviationRulesService.getCatalog();
  }

  @Put('types/:taskType/tags')
  updateTypeTags(
    @Param('taskType', taskTypePipe) taskType: TaskType,
    @Body() dto: UpdateDeviationTypeTagsDto,
  ): Promise<{ taskType: TaskType; tagIds: number[] }> {
    return this.deviationRulesService.updateTypeTags(taskType, dto.tagIds);
  }

  @Patch('overrides/:id')
  updateOverride(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDeviationOverrideDto): Promise<DeviationOverrideView> {
    return this.deviationRulesService.updateOverride(id, dto);
  }

  @Delete('overrides/:id')
  removeOverride(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.deviationRulesService.removeOverride(id);
  }

  @Put(':taskType/:signalKey')
  upsertRule(
    @Param('taskType', taskTypePipe) taskType: TaskType,
    @Param('signalKey') signalKey: string,
    @Body() dto: UpsertDeviationRuleDto,
  ): Promise<DeviationCatalogSignal> {
    return this.deviationRulesService.upsertRule(taskType, signalKey, dto);
  }

  @Post(':taskType/:signalKey/overrides')
  createOverride(
    @Param('taskType', taskTypePipe) taskType: TaskType,
    @Param('signalKey') signalKey: string,
    @Body() dto: CreateDeviationOverrideDto,
  ): Promise<DeviationOverrideView> {
    return this.deviationRulesService.createOverride(taskType, signalKey, dto);
  }
}
