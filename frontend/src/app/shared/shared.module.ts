import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatTableModule } from '@angular/material/table';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { BackupJobsTableComponent } from './components/backup-jobs-table/backup-jobs-table.component';
import { BackupJobsSummaryComponent } from './components/backup-jobs-summary/backup-jobs-summary.component';
import { ConfirmDialogComponent } from './components/confirm-dialog/confirm-dialog.component';
import { DrawerShellComponent } from './components/drawer-shell/drawer-shell.component';
import { DialogShellComponent } from './components/dialog-shell/dialog-shell.component';
import { CardShellComponent } from './components/card-shell/card-shell.component';
import { UserAvatarComponent } from './components/user-avatar/user-avatar.component';
import { ToastComponent } from './components/toast/toast.component';
import { LocalDatePipe } from './pipes/local-date.pipe';

@NgModule({
  declarations: [LocalDatePipe, ConfirmDialogComponent, UserAvatarComponent, CardShellComponent, DialogShellComponent, BackupJobsTableComponent, BackupJobsSummaryComponent, DrawerShellComponent, ToastComponent],
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatTableModule, MatSnackBarModule],
  exports: [LocalDatePipe, ConfirmDialogComponent, UserAvatarComponent, CardShellComponent, DialogShellComponent, BackupJobsTableComponent, BackupJobsSummaryComponent, DrawerShellComponent],
})
export class SharedModule {}
