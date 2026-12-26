import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';
import { ClientsModule } from '../clients/clients.module';
import { TechniciansModule } from '../technicians/technicians.module';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { OdooIntegrationModule } from '../integrations/odoo/odoo-integration.module';
import { InfradocIntegrationModule } from '../integrations/infradoc/infradoc-integration.module';
import { TaskConfigModule } from '../task-config/task-config.module';
import { TicketLogModule } from '../ticket-log/ticket-log.module';
import { Task } from './task.entity';
import { TaskHistory } from './task-history.entity';
import { TaskHistoryService } from './task-history.service';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Task, MaintenanceLog, VeeamClientConfig, TaskHistory]),
    ClientsModule,
    TechniciansModule,
    OdooIntegrationModule,
    InfradocIntegrationModule,
    TaskConfigModule,
    TicketLogModule,
  ],
  controllers: [TasksController],
  providers: [TasksService, TaskHistoryService, JwtAuthGuard, RolesGuard],
  exports: [TasksService],
})
export class TasksModule {}
