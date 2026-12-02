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
import { MatTabsModule } from '@angular/material/tabs';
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
import { TechniciansComponent } from './technicians/technicians.component';
import { AssignTechnicianDialogComponent } from './technicians/assign-technician-dialog/assign-technician-dialog.component';
import { SyncComponent } from './sync/sync.component';
import { SharedModule } from '../../shared/shared.module';
import { IntegracionesComponent } from './integraciones/integraciones.component';
import { IntegrationPanelComponent } from './integraciones/integration-panel/integration-panel.component';
import { TaskConfigComponent } from './task-config/task-config.component';
import { TaskEditDialogComponent } from './task-config/task-edit-dialog/task-edit-dialog.component';
import { NotificationsConfigComponent } from './notifications-config/notifications-config.component';
import { NotificationsTypeEditDialogComponent } from './notifications-config/type-edit-dialog/notifications-type-edit-dialog.component';
import { UrgentTicketsDialogComponent } from './notifications-config/urgent-tickets-dialog/urgent-tickets-dialog.component';
import { DeviationRulesComponent } from './deviation-rules/deviation-rules.component';
import { DeviationRuleEditDialogComponent } from './deviation-rules/deviation-rule-edit-dialog/deviation-rule-edit-dialog.component';
import { BackupsConfigComponent } from './backups-config/backups-config.component';
import { BackupsConfigDialogComponent } from './backups-config/backups-config-dialog/backups-config-dialog.component';
import { NetworkConfigComponent } from './network-config/network-config.component';
import { NetworkSiteDialogComponent } from './network-config/network-site-dialog/network-site-dialog.component';

@NgModule({
  declarations: [
    AdminLayoutComponent,
    UsersComponent,
    UserFormDialogComponent,
    PasswordDisplayDialogComponent,
    TechniciansComponent,
    AssignTechnicianDialogComponent,
    SyncComponent,
    IntegracionesComponent,
    IntegrationPanelComponent,
    TaskConfigComponent,
    TaskEditDialogComponent,
    NotificationsConfigComponent,
    NotificationsTypeEditDialogComponent,
    UrgentTicketsDialogComponent,
    DeviationRulesComponent,
    DeviationRuleEditDialogComponent,
    BackupsConfigComponent,
    BackupsConfigDialogComponent,
    NetworkConfigComponent,
    NetworkSiteDialogComponent,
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
    MatTabsModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatCheckboxModule,
    MatAutocompleteModule,
    MatIconModule,
    MatTooltipModule,
    MatSlideToggleModule,
    MatExpansionModule,
    AdminRoutingModule,
    SharedModule,
  ],
})
export class AdminModule {}
