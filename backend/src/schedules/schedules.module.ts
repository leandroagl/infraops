import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TasksModule } from '../tasks/tasks.module';
import { TechniciansModule } from '../technicians/technicians.module';
import { Task } from '../tasks/task.entity';
import { TaskConfigModule } from '../task-config/task-config.module';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';
import { InfradocIntegrationModule } from '../integrations/infradoc/infradoc-integration.module';
import { ClientSchedule } from './client-schedule.entity';
import { DevCycleController } from './dev-cycle.controller';
import { DevCycleGuard } from './dev-cycle.guard';
import { DevCycleService } from './dev-cycle.service';
import { RotationConfig } from './rotation-config.entity';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ClientSchedule, RotationConfig, Task, VeeamClientConfig]),
    TasksModule,
    TechniciansModule,
    TaskConfigModule,
    InfradocIntegrationModule,
  ],
  controllers: [SchedulesController, DevCycleController],
  providers: [SchedulesService, DevCycleService, DevCycleGuard, JwtAuthGuard, RolesGuard],
  exports: [SchedulesService],
})
export class SchedulesModule {}
