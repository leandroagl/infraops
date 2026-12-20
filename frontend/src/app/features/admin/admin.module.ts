import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialogModule } from '@angular/material/dialog';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { MatSortModule } from '@angular/material/sort';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatExpansionModule } from '@angular/material/expansion';
import { AdminRoutingModule } from './admin-routing.module';
import { AdminLayoutComponent } from './admin-layout/admin-layout.component';
import { UsersComponent } from './users/users.component';
import { UserFormDialogComponent } from './users/user-form-dialog/user-form-dialog.component';
import { PasswordDisplayDialogComponent } from './users/password-display-dialog/password-display-dialog.component';
import { SharedModule } from '../../shared/shared.module';
import { IntegracionesComponent } from './integraciones/integraciones.component';
import { IntegrationPanelComponent } from './integraciones/integration-panel/integration-panel.component';
import { TaskConfigComponent } from './task-config/task-config.component';
import { TaskEditDialogComponent } from './task-config/task-edit-dialog/task-edit-dialog.component';
import { NotificationsConfigComponent } from './notifications-config/notifications-config.component';
import { SlaDigestConfigComponent } from './sla-digest-config/sla-digest-config.component';
import { NotificationsTypeEditDialogComponent } from './notifications-config/type-edit-dialog/notifications-type-edit-dialog.component';
import { DeviationRulesComponent } from './deviation-rules/deviation-rules.component';
import { SignalOverridesPanelComponent } from './signal-rules/signal-overrides-panel/signal-overrides-panel.component';
import { SignalTextsDialogComponent } from './signal-rules/signal-texts-dialog/signal-texts-dialog.component';
import { SignalRuleRowComponent } from './signal-rules/signal-rule-row/signal-rule-row.component';
import { BackupsConfigComponent } from './backups-config/backups-config.component';
import { BackupsConfigDialogComponent } from './backups-config/backups-config-dialog/backups-config-dialog.component';
import { UnifiSitesComponent } from './unifi-sites/unifi-sites.component';
import { PrtgProbesComponent } from './prtg-probes/prtg-probes.component';
import { PrtgProbeDialogComponent } from './prtg-probes/prtg-probe-dialog/prtg-probe-dialog.component';
import { AuditComponent } from './audit/audit.component';
import { AuditAccessComponent } from './audit/access/audit-access.component';
import { TicketLogComponent } from './audit/ticket-log/ticket-log.component';
import { UnifiSiteDialogComponent } from './unifi-sites/unifi-site-dialog/unifi-site-dialog.component';
import { MonitoringConfigComponent } from './monitoring-config/monitoring-config.component';
import { SourceRulesComponent } from './monitoring-config/source-rules/source-rules.component';
import { MaintenanceConfigComponent } from './maintenance-config/maintenance-config.component';
import { MatTabsModule } from '@angular/material/tabs';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MaintenancePlanningComponent } from './maintenance-planning/maintenance-planning.component';
import { RotationModalComponent } from './maintenance-planning/rotation-modal/rotation-modal.component';

@NgModule({
  declarations: [
    AdminLayoutComponent,
    UsersComponent,
    UserFormDialogComponent,
    PasswordDisplayDialogComponent,
    IntegracionesComponent,
    IntegrationPanelComponent,
    TaskConfigComponent,
    TaskEditDialogComponent,
    NotificationsConfigComponent,
    SlaDigestConfigComponent,
    NotificationsTypeEditDialogComponent,
    DeviationRulesComponent,
    SignalOverridesPanelComponent,
    SignalTextsDialogComponent,
    SignalRuleRowComponent,
    BackupsConfigComponent,
    BackupsConfigDialogComponent,
    UnifiSitesComponent,
    AuditComponent,
    AuditAccessComponent,
    TicketLogComponent,
    UnifiSiteDialogComponent,
    PrtgProbesComponent,
    PrtgProbeDialogComponent,
    MonitoringConfigComponent,
    SourceRulesComponent,
    MaintenanceConfigComponent,
    MaintenancePlanningComponent,
    RotationModalComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatMenuModule,
    MatDialogModule,
    MatSnackBarModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatProgressSpinnerModule,
    MatProgressBarModule,
    MatTableModule,
    MatSortModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatCheckboxModule,
    MatAutocompleteModule,
    MatIconModule,
    MatTooltipModule,
    MatSlideToggleModule,
    MatExpansionModule,
    MatTabsModule,
    MatButtonToggleModule,
    AdminRoutingModule,
    SharedModule,
  ],
})
export class AdminModule {}
