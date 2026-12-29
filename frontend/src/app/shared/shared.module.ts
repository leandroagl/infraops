import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatTableModule } from '@angular/material/table';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterModule } from '@angular/router';
import { BackupJobsTableComponent } from './components/backup-jobs-table/backup-jobs-table.component';
import { BackupSourceGroupComponent } from './components/backup-source-group/backup-source-group.component';
import { BackupJobsSummaryComponent } from './components/backup-jobs-summary/backup-jobs-summary.component';
import { ConfirmDialogComponent } from './components/confirm-dialog/confirm-dialog.component';
import { DrawerShellComponent } from './components/drawer-shell/drawer-shell.component';
import { DialogShellComponent } from './components/dialog-shell/dialog-shell.component';
import { CardShellComponent } from './components/card-shell/card-shell.component';
import { UserAvatarComponent } from './components/user-avatar/user-avatar.component';
import { ToastComponent } from './components/toast/toast.component';
import { CycleDevToolsComponent } from './components/cycle-dev-tools/cycle-dev-tools.component';
import { CycleGenerationComponent } from './components/cycle-generation/cycle-generation.component';
import { DocGapListComponent } from './components/doc-gap-list/doc-gap-list.component';
import { SortToggleComponent } from './components/sort-toggle/sort-toggle.component';
import { LocalDatePipe } from './pipes/local-date.pipe';

@NgModule({
  declarations: [LocalDatePipe, ConfirmDialogComponent, UserAvatarComponent, CardShellComponent, DialogShellComponent, BackupJobsTableComponent, BackupSourceGroupComponent, BackupJobsSummaryComponent, DrawerShellComponent, ToastComponent, CycleGenerationComponent, CycleDevToolsComponent, SortToggleComponent, DocGapListComponent],
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatTableModule, MatSnackBarModule, MatProgressSpinnerModule, MatTooltipModule, RouterModule],
  exports: [LocalDatePipe, ConfirmDialogComponent, UserAvatarComponent, CardShellComponent, DialogShellComponent, BackupJobsTableComponent, BackupSourceGroupComponent, BackupJobsSummaryComponent, DrawerShellComponent, CycleGenerationComponent, SortToggleComponent, DocGapListComponent],
})
export class SharedModule {}
