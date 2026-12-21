import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { RouterModule, Routes } from '@angular/router';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DashboardComponent } from './dashboard.component';
import { DashboardService } from './dashboard.service';

const routes: Routes = [
  { path: '', component: DashboardComponent },
];

@NgModule({ declarations: [DashboardComponent], imports: [CommonModule, MatProgressSpinnerModule, MatButtonModule, MatTooltipModule, RouterModule.forChild(routes)], providers: [DashboardService, provideHttpClient(withXhr(), withInterceptorsFromDi())] })
export class DashboardModule {}
