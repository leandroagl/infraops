import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { SharedModule } from '../../shared/shared.module';
import { TeamRoutingModule } from './team-routing.module';
import { TeamSheetComponent } from './team-sheet/team-sheet.component';

@NgModule({
  declarations: [TeamSheetComponent],
  imports: [CommonModule, MatButtonModule, MatProgressBarModule, SharedModule, TeamRoutingModule],
})
export class TeamModule {}
