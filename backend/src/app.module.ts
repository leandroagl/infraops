import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { TechniciansModule } from './technicians/technicians.module';
import { TasksModule } from './tasks/tasks.module';
import { MaintenanceLogsModule } from './maintenance-logs/maintenance-logs.module';
import { InfradocIntegrationModule } from './integrations/infradoc/infradoc-integration.module';
import { OdooIntegrationModule } from './integrations/odoo/odoo-integration.module';
import { ClientsModule } from './clients/clients.module';
import { VmwareIntegrationModule } from './integrations/vmware/vmware-integration.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SchedulesModule } from './schedules/schedules.module';
import { TaskConfigModule } from './task-config/task-config.module';
import { IntegrationConfigModule } from './integration-config/integration-config.module';
import { DeviationRulesModule } from './deviation-rules/deviation-rules.module';
import { MaintenanceDeviationsModule } from './maintenance-deviations/maintenance-deviations.module';
import { BackupsModule } from './backups/backups.module';
import { AppNotificationsModule } from './app-notifications/app-notifications.module';
import { UnifiModule } from './unifi/unifi.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { MonitoringModule } from './monitoring/monitoring.module';
import { VeeamControlModule } from './veeam-control/veeam-control.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: parseInt(process.env.DB_PORT ?? '5432', 10),
      username: process.env.DB_USER ?? 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.DB_NAME ?? 'infraops',
      entities: [__dirname + '/**/*.entity{.ts,.js}'],
      migrations: [__dirname + '/migrations/*{.ts,.js}'],
      synchronize: false,
    }),
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'uploads', 'avatars'),
      serveRoot: '/avatars',
      serveStaticOptions: { index: false },
    }),
    ScheduleModule.forRoot(),
    AuthModule,
    UsersModule,
    OdooIntegrationModule,
    ClientsModule,
    TechniciansModule,
    TasksModule,
    MaintenanceLogsModule,
    InfradocIntegrationModule,
    VmwareIntegrationModule,
    NotificationsModule,
    SchedulesModule,
    TaskConfigModule,
    IntegrationConfigModule,
    DeviationRulesModule,
    MaintenanceDeviationsModule,
    BackupsModule,
    AppNotificationsModule,
    UnifiModule,
    DashboardModule,
    MonitoringModule,
    VeeamControlModule,
  ],
})
export class AppModule {}
