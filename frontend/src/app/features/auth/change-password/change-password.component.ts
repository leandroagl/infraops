import { Component, ChangeDetectionStrategy } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

// Misma política que ChangePasswordDto del backend: 10+ caracteres, al menos una letra y un número.
// El backend además rechaza repetir la actual o contener el usuario del email.
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_PATTERN = /^(?=.*\p{L})(?=.*\d)/u;

@Component({
    selector: 'app-change-password',
    templateUrl: './change-password.component.html',
    styleUrls: ['./change-password.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ChangePasswordComponent {
  form: FormGroup;
  loading = false;
  errorMessage = '';

  constructor(
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
  ) {
    this.form = this.fb.group(
      {
        currentPassword: ['', Validators.required],
        newPassword:     ['', [
          Validators.required,
          Validators.minLength(PASSWORD_MIN_LENGTH),
          Validators.pattern(PASSWORD_PATTERN),
        ]],
        confirmPassword: ['', Validators.required],
      },
      { validators: this.passwordsMatch },
    );
  }

  private passwordsMatch(group: AbstractControl): ValidationErrors | null {
    const newPass     = group.get('newPassword')?.value;
    const confirmPass = group.get('confirmPassword')?.value;
    return newPass === confirmPass ? null : { passwordsMismatch: true };
  }

  submit(): void {
    if (this.form.invalid) return;

    this.loading = true;
    this.errorMessage = '';

    const { currentPassword, newPassword } = this.form.value;
    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.auth.clearMustChangePassword();
        this.loading = false;
        this.router.navigate(['/dashboard']);
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        this.errorMessage = this.messageFor(err);
      },
    });
  }

  /** 400 = la política rechazó la contraseña nueva (mensaje del backend); el resto, la actual es incorrecta. */
  private messageFor(err: HttpErrorResponse): string {
    const msg: unknown = err.error?.message;
    if (err.status === 400 && msg) return Array.isArray(msg) ? String(msg[0]) : String(msg);
    return 'La contraseña actual es incorrecta. Intentá de nuevo.';
  }
}
