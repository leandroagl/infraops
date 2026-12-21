import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HttpErrorResponse } from '@angular/common/http';
import { throwError } from 'rxjs';

import { ChangePasswordComponent } from './change-password.component';
import { AuthService } from '../../../core/services/auth.service';

describe('ChangePasswordComponent', () => {
  let fixture: ComponentFixture<ChangePasswordComponent>;
  let component: ChangePasswordComponent;
  let authService: jasmine.SpyObj<AuthService>;

  beforeEach(async () => {
    authService = jasmine.createSpyObj('AuthService', ['changePassword', 'clearMustChangePassword']);

    await TestBed.configureTestingModule({
      declarations: [ChangePasswordComponent],
      imports: [
        ReactiveFormsModule,
        RouterTestingModule,
        NoopAnimationsModule,
        MatFormFieldModule,
        MatInputModule,
        MatButtonModule,
        MatProgressSpinnerModule,
      ],
      providers: [{ provide: AuthService, useValue: authService }],
    }).compileComponents();

    fixture = TestBed.createComponent(ChangePasswordComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const newPassword = () => component.form.get('newPassword')!;

  describe('política de contraseña', () => {
    it('acepta 10 caracteres con letra y número', () => {
      newPassword().setValue('abcdefghi1');
      expect(newPassword().valid).toBeTrue();
    });

    it('rechaza menos de 10 caracteres', () => {
      newPassword().setValue('abcdefgh1');
      expect(newPassword().hasError('minlength')).toBeTrue();
    });

    it('rechaza sin números o sin letras', () => {
      newPassword().setValue('abcdefghijk');
      expect(newPassword().hasError('pattern')).toBeTrue();
      newPassword().setValue('12345678901');
      expect(newPassword().hasError('pattern')).toBeTrue();
    });

    it('cuenta acentos y ñ como letras', () => {
      newPassword().setValue('ñandú12345');
      expect(newPassword().valid).toBeTrue();
    });
  });

  describe('errores del backend', () => {
    const fillAndSubmit = () => {
      component.form.setValue({
        currentPassword: 'actual',
        newPassword: 'abcdefghi1',
        confirmPassword: 'abcdefghi1',
      });
      component.submit();
    };

    it('401 → contraseña actual incorrecta', () => {
      authService.changePassword.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 401, error: { message: 'Credenciales inválidas' } })),
      );
      fillAndSubmit();
      expect(component.errorMessage).toBe('La contraseña actual es incorrecta. Intentá de nuevo.');
    });

    it('400 → muestra el mensaje de la política que devuelve el backend', () => {
      authService.changePassword.and.returnValue(
        throwError(() => new HttpErrorResponse({
          status: 400,
          error: { message: 'La contraseña no puede contener tu usuario' },
        })),
      );
      fillAndSubmit();
      expect(component.errorMessage).toBe('La contraseña no puede contener tu usuario');
    });

    it('400 de validación (mensaje en array) → muestra el primero', () => {
      authService.changePassword.and.returnValue(
        throwError(() => new HttpErrorResponse({
          status: 400,
          error: { message: ['La contraseña debe tener al menos 10 caracteres', 'otro'] },
        })),
      );
      fillAndSubmit();
      expect(component.errorMessage).toBe('La contraseña debe tener al menos 10 caracteres');
    });
  });
});
