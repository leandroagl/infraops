import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let auth: AuthService;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
    imports: [RouterTestingModule],
    providers: [AuthGuard, AuthService, provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()]
});
    guard  = TestBed.inject(AuthGuard);
    auth   = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    localStorage.clear();
  });

  afterEach(() => localStorage.clear());

  it('permite acceso cuando está autenticado y sin cambio de contraseña pendiente', () => {
    spyOn(auth, 'isAuthenticated').and.returnValue(true);
    spyOn(auth, 'mustChangePassword').and.returnValue(false);
    expect(guard.canActivate()).toBeTrue();
  });

  it('redirige a /login cuando no está autenticado', () => {
    spyOn(auth, 'isAuthenticated').and.returnValue(false);
    const nav = spyOn(router, 'navigate');
    expect(guard.canActivate()).toBeFalse();
    expect(nav).toHaveBeenCalledWith(['/login']);
  });

  describe('canActivateChild (rol DISPLAY)', () => {
    const state = (url: string) => ({ url }) as RouterStateSnapshot;
    const route = {} as ActivatedRouteSnapshot;

    it('permite a DISPLAY entrar a /dashboard', () => {
      spyOn(auth, 'isDisplay').and.returnValue(true);
      expect(guard.canActivateChild(route, state('/dashboard'))).toBeTrue();
    });

    it('redirige a DISPLAY a /dashboard desde cualquier otra ruta', () => {
      spyOn(auth, 'isDisplay').and.returnValue(true);
      const result = guard.canActivateChild(route, state('/admin/usuarios'));
      expect(result instanceof UrlTree).toBeTrue();
      expect(router.serializeUrl(result as UrlTree)).toBe('/dashboard');
    });

    it('no restringe rutas a los demás roles', () => {
      spyOn(auth, 'isDisplay').and.returnValue(false);
      expect(guard.canActivateChild(route, state('/admin/usuarios'))).toBeTrue();
    });
  });

  it('redirige a /login/change-password cuando mustChangePassword es true', () => {
    spyOn(auth, 'isAuthenticated').and.returnValue(true);
    spyOn(auth, 'mustChangePassword').and.returnValue(true);
    const nav = spyOn(router, 'navigate');
    expect(guard.canActivate()).toBeFalse();
    expect(nav).toHaveBeenCalledWith(['/login/change-password']);
  });
});
