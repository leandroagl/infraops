import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatTableModule } from '@angular/material/table';
import { BackupJobsTableComponent } from './components/backup-jobs-table/backup-jobs-table.component';
import { BackupJobsSummaryComponent } from './components/backup-jobs-summary/backup-jobs-summary.component';
import { ConfirmDialogComponent } from './components/confirm-dialog/confirm-dialog.component';
import { DrawerShellComponent } from './components/drawer-shell/drawer-shell.component';
import { DocCardShellComponent } from './components/doc-card-shell/doc-card-shell.component';
import { UserAvatarComponent } from './components/user-avatar/user-avatar.component';
import { LocalDatePipe } from './pipes/local-date.pipe';

@NgModule({
  declarations: [LocalDatePipe, ConfirmDialogComponent, UserAvatarComponent, DocCardShellComponent, BackupJobsTableComponent, BackupJobsSummaryComponent, DrawerShellComponent],
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatTableModule],
  exports: [LocalDatePipe, ConfirmDialogComponent, UserAvatarComponent, DocCardShellComponent, BackupJobsTableComponent, BackupJobsSummaryComponent, DrawerShellComponent],
})
export class SharedModule {}
