import { Component, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../../core/services/auth.service';

@Component({
    selector: 'app-login',
    templateUrl: './login.component.html',
    styleUrls: ['./login.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class LoginComponent {
  form: FormGroup;
  loading = false;
  errorMessage = '';

  constructor(
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
  ) {
    this.form = this.fb.group({
      email:    ['', [Validators.required, Validators.email]],
      password: ['', Validators.required],
    });
  }

  submit(): void {
    if (this.form.invalid) return;

    this.loading = true;
    this.errorMessage = '';

    const { email, password } = this.form.value;
    this.auth.login(email, password).subscribe({
      next: (res) => {
        this.loading = false;
        if (res.mustChangePassword) {
          this.router.navigate(['/login/change-password']);
        } else {
          this.router.navigate(['/dashboard']);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        this.errorMessage = loginErrorMessage(err);
      },
    });
  }
}

const GENERIC_ERROR = 'Email o contraseña incorrectos. Intentá de nuevo.';

/** Traduce la respuesta de POST /auth/login a un mensaje para el usuario. */
function loginErrorMessage(err: HttpErrorResponse): string {
  const body = (err.error ?? {}) as { lockedUntil?: string; remainingAttempts?: number };

  if (err.status === 423 && body.lockedUntil) {
    return `Cuenta bloqueada hasta las ${formatHourMinute(new Date(body.lockedUntil))} por demasiados intentos fallidos.`;
  }
  if (err.status === 429) {
    return 'Demasiados intentos desde esta conexión. Esperá unos minutos y probá de nuevo.';
  }
  if (err.status === 401 && typeof body.remainingAttempts === 'number') {
    const n = body.remainingAttempts;
    return n === 1
      ? 'Email o contraseña incorrectos. Te queda 1 intento antes del bloqueo.'
      : `Email o contraseña incorrectos. Te quedan ${n} intentos antes del bloqueo.`;
  }
  return GENERIC_ERROR;
}

function formatHourMinute(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
