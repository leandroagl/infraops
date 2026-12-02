import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AlertsConfigComponent } from './alerts-config.component';
import { AlertsService } from '../../../core/services/alerts.service';
import type { UnifiAutoConfig } from '../../../core/models/alerts.models';

const cfg: UnifiAutoConfig = { enabled: true, severities: ['critical', 'high'], helpdeskTeamId: 7, tagIds: [3] };

describe('AlertsConfigComponent', () => {
  let fixture: ComponentFixture<AlertsConfigComponent>;
  let svc: jasmine.SpyObj<AlertsService>;

  beforeEach(async () => {
    svc = jasmine.createSpyObj('AlertsService', ['getAutoConfig', 'patchAutoConfig']);
    svc.getAutoConfig.and.returnValue(of(cfg));

    await TestBed.configureTestingModule({
      declarations: [AlertsConfigComponent],
      imports: [
        NoopAnimationsModule, ReactiveFormsModule, MatSnackBarModule, MatCheckboxModule, MatFormFieldModule,
        MatInputModule, MatSelectModule, MatButtonModule, MatProgressSpinnerModule,
      ],
      providers: [{ provide: AlertsService, useValue: svc }],
    }).compileComponents();
    fixture = TestBed.createComponent(AlertsConfigComponent);
    fixture.detectChanges();
  });

  it('carga la config y la vuelca al form', () => {
    expect(svc.getAutoConfig).toHaveBeenCalled();
    expect(fixture.componentInstance.autoForm.value).toEqual(cfg);
  });

  it('guardar llama patchAutoConfig con el valor del form', () => {
    svc.patchAutoConfig.and.returnValue(of(cfg));
    fixture.componentInstance.autoForm.patchValue({ helpdeskTeamId: 9 });
    fixture.componentInstance.saveAutoConfig();
    expect(svc.patchAutoConfig).toHaveBeenCalledWith({ ...cfg, helpdeskTeamId: 9 });
  });
});
