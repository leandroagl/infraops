import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { ConfirmDialogComponent } from './components/confirm-dialog/confirm-dialog.component';
import { DocCardShellComponent } from './components/doc-card-shell/doc-card-shell.component';
import { UserAvatarComponent } from './components/user-avatar/user-avatar.component';
import { LocalDatePipe } from './pipes/local-date.pipe';

@NgModule({
  declarations: [LocalDatePipe, ConfirmDialogComponent, UserAvatarComponent, DocCardShellComponent],
  imports: [CommonModule, MatDialogModule, MatButtonModule],
  exports: [LocalDatePipe, ConfirmDialogComponent, UserAvatarComponent, DocCardShellComponent],
})
export class SharedModule {}
