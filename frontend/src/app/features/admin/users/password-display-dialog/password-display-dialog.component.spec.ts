import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { PasswordDisplayDialogComponent } from './password-display-dialog.component';
import { SharedModule } from '../../../../shared/shared.module';

describe('PasswordDisplayDialogComponent', () => {
  let fixture: ComponentFixture<PasswordDisplayDialogComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [PasswordDisplayDialogComponent],
      imports: [NoopAnimationsModule, MatDialogModule, MatButtonModule, SharedModule],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { name: 'Gian', plainPassword: 'Xy9-abc' } },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PasswordDisplayDialogComponent);
    fixture.detectChanges();
  });

  it('shell ok con el nombre del usuario como subtítulo', () => {
    expect(el().querySelector('app-dialog-shell')!.classList.contains('dlg-intent--ok')).toBe(true);
    expect(el().querySelector('.dlg-title')?.textContent?.trim()).toBe('Contraseña temporal');
    expect(el().querySelector('.dlg-subtitle')?.textContent?.trim()).toBe('Gian');
  });

  it('no muestra ✕: la contraseña se ve una sola vez y se cierra con "Listo"', () => {
    expect(el().querySelector('button.dlg-close')).toBeNull();
    expect(el().querySelector('.dlg-primary')?.textContent?.trim()).toBe('Listo');
  });

  it('muestra la contraseña', () => {
    expect(el().textContent).toContain('Xy9-abc');
  });
});
