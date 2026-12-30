import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { TeamSheetComponent } from './team-sheet/team-sheet.component';

const routes: Routes = [{ path: '', component: TeamSheetComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class TeamRoutingModule {}
