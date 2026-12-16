import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './services/auth.service';

/**
 * APP_INITIALIZER: el access vive en memoria, así que al recargar la página se pide uno nuevo con
 * el refresh (cookie) antes de que corran los guards.
 * - 401: la sesión murió → se limpia y el guard manda al login.
 * - Otro error (servidor caído): se conserva la sesión; el interceptor reintenta el refresh cuando
 *   haya un 401. Así una tele que arranca sin red no queda en el login.
 */
export function initAuth(auth: AuthService): () => Promise<void> {
  return async () => {
    ['token', 'mustChangePassword'].forEach(k => localStorage.removeItem(k));
    if (!auth.getCurrentUser()) return;
    try {
      await firstValueFrom(auth.refresh());
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 401) auth.clearSession();
    }
  };
}
