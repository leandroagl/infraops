import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MaintenanceDeviation } from '../maintenance-deviations/maintenance-deviation.entity';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { Task } from '../tasks/task.entity';
import { TasksModule } from '../tasks/tasks.module';
import { Technician } from '../technicians/technician.entity';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';

@Module({
  imports: [TypeOrmModule.forFeature([Task, MaintenanceLog, MaintenanceDeviation, Technician]), TasksModule],
  controllers: [TeamController],
  providers: [TeamService],
})
export class TeamModule {}
