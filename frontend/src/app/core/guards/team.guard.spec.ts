import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { UserRole } from '../models/auth.models';
import { TeamGuard } from './team.guard';

describe('TeamGuard', () => {
  let role: UserRole | null;
  let router: jasmine.SpyObj<Router>;
  let guard: TeamGuard;

  beforeEach(() => {
    router = jasmine.createSpyObj('Router', ['navigate']);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { getCurrentUser: () => (role ? { role } : null) } },
        { provide: Router, useValue: router },
      ],
    });
    guard = TestBed.inject(TeamGuard);
  });

  for (const allowed of ['ADMIN', 'TL', 'COORDINATOR'] as UserRole[]) {
    it(`${allowed} entra`, () => {
      role = allowed;
      expect(guard.canActivate()).toBeTrue();
      expect(router.navigate).not.toHaveBeenCalled();
    });
  }

  for (const denied of ['TECHNICIAN', 'DISPLAY'] as UserRole[]) {
    it(`${denied} vuelve al dashboard`, () => {
      role = denied;
      expect(guard.canActivate()).toBeFalse();
      expect(router.navigate).toHaveBeenCalledOnceWith(['/dashboard']);
    });
  }

  it('sin sesión va al login', () => {
    role = null;
    expect(guard.canActivate()).toBeFalse();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login']);
  });
});
