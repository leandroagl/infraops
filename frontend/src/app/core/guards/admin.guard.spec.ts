import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { AdminGuard } from './admin.guard';
import { AuthService } from '../services/auth.service';
import { UserRole } from '../models/auth.models';

describe('AdminGuard', () => {
  let guard: AdminGuard;
  let authSpy: jasmine.SpyObj<AuthService>;
  let router: Router;
  const route = {} as ActivatedRouteSnapshot;
  const at = (url: string): RouterStateSnapshot => ({ url }) as RouterStateSnapshot;

  const userWith = (role: UserRole) => ({
    id: 'uuid-1', name: 'User', email: 'u@ondra.com.ar', role, technicianId: null, avatarUrl: null,
  });

  beforeEach(() => {
    authSpy = jasmine.createSpyObj('AuthService', ['getCurrentUser']);
    TestBed.configureTestingModule({
      imports: [RouterTestingModule],
      providers: [
        AdminGuard,
        { provide: AuthService, useValue: authSpy },
      ],
    });
    guard = TestBed.inject(AdminGuard);
    router = TestBed.inject(Router);
  });

  it('ADMIN entra a cualquier sección de Admin', () => {
    authSpy.getCurrentUser.and.returnValue(userWith('ADMIN'));
    expect(guard.canActivate(route, at('/admin/integraciones'))).toBeTrue();
    expect(guard.canActivateChild(route, at('/admin/users'))).toBeTrue();
  });

  for (const role of ['TL', 'COORDINATOR'] as UserRole[]) {
    it(`${role} entra a Auditoría (Tickets Odoo)`, () => {
      authSpy.getCurrentUser.and.returnValue(userWith(role));
      expect(guard.canActivate(route, at('/admin/auditoria?tab=tickets'))).toBeTrue();
      expect(guard.canActivateChild(route, at('/admin/auditoria'))).toBeTrue();
    });

    it(`${role} en otra sección de Admin va a Auditoría`, () => {
      authSpy.getCurrentUser.and.returnValue(userWith(role));
      const navSpy = spyOn(router, 'navigate');
      expect(guard.canActivateChild(route, at('/admin/integraciones'))).toBeFalse();
      expect(navSpy).toHaveBeenCalledWith(['/admin/auditoria']);
    });
  }

  it('devuelve false y redirige a /dashboard para rol TECHNICIAN', () => {
    authSpy.getCurrentUser.and.returnValue(userWith('TECHNICIAN'));
    const navSpy = spyOn(router, 'navigate');
    expect(guard.canActivate(route, at('/admin/auditoria'))).toBeFalse();
    expect(navSpy).toHaveBeenCalledWith(['/dashboard']);
  });

  it('devuelve false y redirige cuando no hay sesión', () => {
    authSpy.getCurrentUser.and.returnValue(null);
    const navSpy = spyOn(router, 'navigate');
    expect(guard.canActivate(route, at('/admin'))).toBeFalse();
    expect(navSpy).toHaveBeenCalledWith(['/login']);
  });
});
