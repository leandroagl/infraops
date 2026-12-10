import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { of } from 'rxjs';
import { RotationModalComponent } from './rotation-modal.component';
import { SchedulesService } from '../../../../core/services/schedules.service';
import { SharedModule } from '../../../../shared/shared.module';

describe('RotationModalComponent', () => {
  let fixture: ComponentFixture<RotationModalComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [RotationModalComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatDialogModule, MatButtonModule, MatButtonToggleModule,
        MatSlideToggleModule, MatProgressBarModule, MatProgressSpinnerModule, SharedModule,
      ],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { isActive: true, frequency: 'EVERY_GENERATION' } },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
        { provide: SchedulesService, useValue: { previewRotation: () => of({ technicians: [] }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RotationModalComponent);
    fixture.detectChanges();
  });

  it('usa dialog-shell "Rotación automática" con intención accent', () => {
    expect(el().querySelector('app-dialog-shell')!.classList.contains('dlg-intent--accent')).toBe(true);
    expect(el().querySelector('.dlg-title')?.textContent?.trim()).toBe('Rotación automática');
    expect(el().querySelector('.dlg-primary')?.textContent?.trim()).toBe('Guardar configuración');
  });

  it('sin emojis en el contenido', () => {
    expect(el().textContent).not.toContain('↺');
    expect(el().textContent).not.toContain('💡');
  });
});
