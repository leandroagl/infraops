import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HttpErrorResponse, provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';

import { LoginComponent } from './login.component';
import { AuthService } from '../../../core/services/auth.service';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let component: LoginComponent;
  let authService: jasmine.SpyObj<AuthService>;
  let router: Router;

  beforeEach(async () => {
    const authSpy = jasmine.createSpyObj('AuthService', ['login']);

    await TestBed.configureTestingModule({
    declarations: [LoginComponent],
    imports: [ReactiveFormsModule,
        RouterTestingModule,
        NoopAnimationsModule,
        MatFormFieldModule,
        MatInputModule,
        MatButtonModule,
        MatProgressSpinnerModule],
    providers: [{ provide: AuthService, useValue: authSpy }, provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()]
}).compileComponents();

    authService = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('muestra el logo de InfraOps (ícono + wordmark) en la marca', () => {
    const img: HTMLImageElement | null = fixture.nativeElement.querySelector('.brand img.brand__logo');
    expect(img).toBeTruthy();
    expect(img!.getAttribute('src')).toBe('assets/img/infraops-wordmark.svg');
    expect(img!.getAttribute('alt')).toBe('InfraOps');
  });

  it('should start with an invalid form', () => {
    expect(component.form.valid).toBeFalse();
  });

  it('should not call login when form is invalid', () => {
    component.submit();
    expect(authService.login).not.toHaveBeenCalled();
  });

  it('should call login with form values on valid submit', () => {
    authService.login.and.returnValue(of({ accessToken: 'tok', user: { id: 1, email: 'a@b.com', role: 'ADMIN' } } as any));
    component.form.setValue({ email: 'a@b.com', password: '1234' });

    component.submit();

    expect(authService.login).toHaveBeenCalledWith('a@b.com', '1234');
  });

  it('should navigate to /dashboard on successful login', fakeAsync(() => {
    authService.login.and.returnValue(of({ accessToken: 'tok', user: { id: 1, email: 'a@b.com', role: 'ADMIN' } } as any));
    const navigateSpy = spyOn(router, 'navigate');
    component.form.setValue({ email: 'a@b.com', password: '1234' });

    component.submit();
    tick();

    expect(navigateSpy).toHaveBeenCalledWith(['/dashboard']);
  }));

  it('should set errorMessage and loading=false on 401 error', fakeAsync(() => {
    authService.login.and.returnValue(throwError(() => ({ status: 401 })));
    component.form.setValue({ email: 'a@b.com', password: 'wrong' });

    component.submit();
    tick();

    expect(component.errorMessage).toBeTruthy();
    expect(component.loading).toBeFalse();
  }));

  it('should set loading=true during request and false after', fakeAsync(() => {
    const subject = new Subject<any>();
    authService.login.and.returnValue(subject.asObservable());
    spyOn(router, 'navigate');
    component.form.setValue({ email: 'a@b.com', password: '1234' });

    component.submit();
    expect(component.loading).toBeTrue();

    subject.next({ accessToken: 'tok', user: { id: 1, email: 'a@b.com', role: 'ADMIN' } });
    subject.complete();
    tick();
    expect(component.loading).toBeFalse();
  }));

  describe('mensajes de error del login', () => {
    const httpError = (status: number, error: object): HttpErrorResponse =>
      new HttpErrorResponse({ status, error });

    beforeEach(() => {
      component.form.setValue({ email: 'a@b.com', password: 'x' });
    });

    it('423 muestra "Cuenta bloqueada hasta HH:mm" con la hora local', () => {
      const until = new Date(2026, 11, 16, 14, 5);
      authService.login.and.returnValue(
        throwError(() => httpError(423, { lockedUntil: until.toISOString() })),
      );

      component.submit();

      expect(component.errorMessage).toBe('Cuenta bloqueada hasta las 14:05 por demasiados intentos fallidos.');
    });

    it('401 con remainingAttempts muestra cuántos intentos quedan', () => {
      authService.login.and.returnValue(
        throwError(() => httpError(401, { message: 'Credenciales inválidas', remainingAttempts: 3 })),
      );

      component.submit();

      expect(component.errorMessage).toBe('Email o contraseña incorrectos. Te quedan 3 intentos antes del bloqueo.');
    });

    it('401 con 1 intento restante usa singular', () => {
      authService.login.and.returnValue(
        throwError(() => httpError(401, { remainingAttempts: 1 })),
      );

      component.submit();

      expect(component.errorMessage).toBe('Email o contraseña incorrectos. Te queda 1 intento antes del bloqueo.');
    });

    it('401 sin remainingAttempts muestra el mensaje genérico', () => {
      authService.login.and.returnValue(throwError(() => httpError(401, { message: 'Credenciales inválidas' })));

      component.submit();

      expect(component.errorMessage).toBe('Email o contraseña incorrectos. Intentá de nuevo.');
    });

    it('429 muestra el aviso de demasiadas solicitudes', () => {
      authService.login.and.returnValue(throwError(() => httpError(429, { message: 'Demasiadas solicitudes.' })));

      component.submit();

      expect(component.errorMessage).toBe('Demasiados intentos desde esta conexión. Esperá unos minutos y probá de nuevo.');
    });
  });
});
