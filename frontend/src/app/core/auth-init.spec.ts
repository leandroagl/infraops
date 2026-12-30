import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { AuthService } from './services/auth.service';
import { initAuth } from './auth-init';

describe('initAuth', () => {
  let auth: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    localStorage.clear();
    auth = jasmine.createSpyObj('AuthService', ['getCurrentUser', 'refresh', 'clearSession']);
  });

  afterEach(() => localStorage.clear());

  it('borra el token viejo de localStorage (versiones anteriores lo guardaban ahí)', async () => {
    localStorage.setItem('token', 'legacy');
    localStorage.setItem('mustChangePassword', 'false');
    auth.getCurrentUser.and.returnValue(null);

    await initAuth(auth)();

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('mustChangePassword')).toBeNull();
  });

  it('sin usuario guardado no intenta refrescar', async () => {
    auth.getCurrentUser.and.returnValue(null);

    await initAuth(auth)();

    expect(auth.refresh).not.toHaveBeenCalled();
  });

  it('con usuario guardado pide un access nuevo con el refresh', async () => {
    auth.getCurrentUser.and.returnValue({ id: 'u1' } as never);
    auth.refresh.and.returnValue(of('new-access'));

    await initAuth(auth)();

    expect(auth.refresh).toHaveBeenCalled();
    expect(auth.clearSession).not.toHaveBeenCalled();
  });

  it('refresh rechazado (401) → limpia la sesión (el guard manda al login)', async () => {
    auth.getCurrentUser.and.returnValue({ id: 'u1' } as never);
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));

    await initAuth(auth)();

    expect(auth.clearSession).toHaveBeenCalled();
  });

  it('servidor caído (status 0) → conserva la sesión: se reintenta cuando vuelva (la tele no cae al login)', async () => {
    auth.getCurrentUser.and.returnValue({ id: 'u1' } as never);
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

    await initAuth(auth)();

    expect(auth.clearSession).not.toHaveBeenCalled();
  });
});
