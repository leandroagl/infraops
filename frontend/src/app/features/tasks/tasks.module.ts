import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { TextFieldModule } from '@angular/cdk/text-field';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialogModule } from '@angular/material/dialog';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatIconModule } from '@angular/material/icon';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatMenuModule } from '@angular/material/menu';
import { MatTableModule } from '@angular/material/table';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { TasksRoutingModule } from './tasks-routing.module';
import { TasksUnifiedComponent } from './tasks-unified.component';
import { KpiStripComponent } from './kpi-strip/kpi-strip.component';
import { CycleTableComponent } from './cycle-table/cycle-table.component';
import { SharedModule } from '../../shared/shared.module';
import { TaskDrawerComponent } from '../technician/task-drawer/task-drawer.component';
import { MaintenanceFormComponent } from '../technician/task-drawer/maintenance-form/maintenance-form.component';
import { ConfirmCloseDialogComponent } from '../technician/task-drawer/confirm-close-dialog/confirm-close-dialog.component';
import { DcHealthCardComponent } from '../technician/task-drawer/maintenance-form/dc-health-card/dc-health-card.component';
import { WindowsControlFieldsComponent } from '../technician/task-drawer/maintenance-form/windows-control-fields/windows-control-fields.component';
import { QnapFormComponent } from '../technician/task-drawer/qnap-form/qnap-form.component';
import { QnapDeviceCardComponent } from '../technician/task-drawer/qnap-form/qnap-device-card/qnap-device-card.component';
import { VeeamFormComponent } from '../technician/task-drawer/veeam-form/veeam-form.component';
import { AvControlFormComponent } from '../technician/task-drawer/av-control-form/av-control-form.component';
import { UpsControlFormComponent } from '../technician/task-drawer/ups-control-form/ups-control-form.component';
import { ServerHostFormComponent } from '../technician/task-drawer/server-host-form/server-host-form.component';
import { RouterFormComponent } from '../technician/task-drawer/router-form/router-form.component';
import { RouterDeviceCardComponent } from '../technician/task-drawer/router-form/router-device-card/router-device-card.component';
import { NetworkDocCardComponent } from '../technician/task-drawer/router-form/network-doc-card/network-doc-card.component';
import { RouterDocCardComponent } from '../technician/task-drawer/router-form/router-doc-card/router-doc-card.component';
import { HaPairChecksComponent } from '../technician/task-drawer/router-form/ha-pair-checks/ha-pair-checks.component';
import { EsxiHostCardComponent } from '../technician/task-drawer/server-host-form/esxi-host-card/esxi-host-card.component';
import { BmcHostCardComponent } from '../technician/task-drawer/server-host-form/bmc-host-card/bmc-host-card.component';
import { ServerDocCardComponent } from '../technician/task-drawer/server-host-form/server-doc-card/server-doc-card.component';
import { NasDocCardComponent } from '../technician/task-drawer/qnap-form/nas-doc-card/nas-doc-card.component';
import { UpsDocCardComponent } from '../technician/task-drawer/ups-control-form/ups-doc-card/ups-doc-card.component';
import { TaskCreateDialogComponent } from './task-create-dialog/task-create-dialog.component';

@NgModule({
  declarations: [
    TasksUnifiedComponent,
    KpiStripComponent,
    CycleTableComponent,
    TaskDrawerComponent,
    MaintenanceFormComponent,
    DcHealthCardComponent,
    WindowsControlFieldsComponent,
    QnapFormComponent,
    QnapDeviceCardComponent,
    VeeamFormComponent,
    AvControlFormComponent,
    UpsControlFormComponent,
    ServerHostFormComponent,
    RouterFormComponent,
    RouterDeviceCardComponent,
    NetworkDocCardComponent,
    RouterDocCardComponent,
    HaPairChecksComponent,
    EsxiHostCardComponent,
    BmcHostCardComponent,
    ServerDocCardComponent,
    NasDocCardComponent,
    UpsDocCardComponent,
    TaskCreateDialogComponent,
    ConfirmCloseDialogComponent,
  ],
  imports: [
    CommonModule,
    ReactiveFormsModule,
    TextFieldModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatButtonModule,
    MatCardModule,
    MatDialogModule,
    MatSnackBarModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatAutocompleteModule,
    MatIconModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatTooltipModule,
    MatMenuModule,
    MatTableModule,
    MatButtonToggleModule,
    TasksRoutingModule,
    SharedModule,
  ],
})
export class TasksModule {}
