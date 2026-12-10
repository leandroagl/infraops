import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { UrgentTicketsDialogComponent } from './urgent-tickets-dialog.component';
import { NotificationsService } from '../../../../core/services/notifications.service';
import { SharedModule } from '../../../../shared/shared.module';

describe('UrgentTicketsDialogComponent', () => {
  let fixture: ComponentFixture<UrgentTicketsDialogComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [UrgentTicketsDialogComponent],
      imports: [NoopAnimationsModule, MatDialogModule, MatButtonModule, MatTableModule, MatProgressSpinnerModule, SharedModule],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { minDays: 6, maxDays: 17 } },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
        { provide: MatSnackBar, useValue: { open: jasmine.createSpy('open') } },
        { provide: NotificationsService, useValue: { getUrgentBacklogPreview: () => of({ count: 0, items: [] }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(UrgentTicketsDialogComponent);
    fixture.detectChanges();
  });

  it('usa dialog-shell warn (crea tickets en Odoo) con el rango de días como subtítulo', () => {
    expect(el().querySelector('app-dialog-shell')!.classList.contains('dlg-intent--warn')).toBe(true);
    expect(el().querySelector('.dlg-title')?.textContent?.trim()).toBe('Tickets urgentes');
    expect(el().querySelector('.dlg-subtitle')?.textContent?.trim()).toBe('Vencimientos entre 6 y 17 días sin ticket');
    expect(el().querySelector('.dlg-primary')?.textContent).toContain('Crear tickets');
  });
});
