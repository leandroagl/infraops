import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { UserFormDialogComponent, UserFormDialogData } from './user-form-dialog.component';
import { UsersService } from '../../../../core/services/users.service';
import { SharedModule } from '../../../../shared/shared.module';
import { User } from '../../../../core/models/user.models';

const user = { id: 'u1', name: 'Gian', email: 'gian@ondra.com.ar', role: 'TECHNICIAN', isActive: true } as User;

describe('UserFormDialogComponent', () => {
  let fixture: ComponentFixture<UserFormDialogComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  const setup = async (data: UserFormDialogData) => {
    await TestBed.configureTestingModule({
      declarations: [UserFormDialogComponent],
      imports: [
        NoopAnimationsModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule,
        MatSelectModule, MatButtonModule, MatProgressSpinnerModule, SharedModule,
      ],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
        { provide: UsersService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(UserFormDialogComponent);
    fixture.detectChanges();
  };

  it('modo create: shell "Nuevo usuario" accent, sin subtítulo, botón "Crear usuario"', async () => {
    await setup({ mode: 'create' });
    expect(el().querySelector('app-dialog-shell')!.classList.contains('dlg-intent--accent')).toBe(true);
    expect(el().querySelector('.dlg-title')?.textContent?.trim()).toBe('Nuevo usuario');
    expect(el().querySelector('.dlg-subtitle')).toBeNull();
    expect(el().querySelector('.dlg-primary')?.textContent).toContain('Crear usuario');
  });

  it('modo edit: título "Editar usuario" y subtítulo con el email', async () => {
    await setup({ mode: 'edit', user });
    expect(el().querySelector('.dlg-title')?.textContent?.trim()).toBe('Editar usuario');
    expect(el().querySelector('.dlg-subtitle')?.textContent?.trim()).toBe('gian@ondra.com.ar');
  });

  it('campos en grilla: nombre a ancho completo, email y rol a media fila', async () => {
    await setup({ mode: 'create' });
    expect(el().querySelector('.dlg-grid > .c12 input[formControlName="name"]')).not.toBeNull();
    expect(el().querySelector('.dlg-grid > .c6 input[formControlName="email"]')).not.toBeNull();
    expect(el().querySelector('.dlg-grid > .c6 mat-select[formControlName="role"]')).not.toBeNull();
  });
});
