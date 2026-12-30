import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, CanActivateChild, Router, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { UserRole } from '../models/auth.models';

/** Secciones de Admin que ven TL y Coordinación (además de ADMIN). */
export const ADMIN_AUDIT_PATH = '/admin/auditoria';
const AUDIT_ONLY_ROLES: UserRole[] = ['TL', 'COORDINATOR'];

/**
 * ADMIN entra a todo Admin. TL y Coordinación solo a Auditoría (tab Tickets Odoo);
 * cualquier otra sección los lleva ahí. El resto de los roles vuelve al dashboard.
 */
@Injectable({ providedIn: 'root' })
export class AdminGuard implements CanActivate, CanActivateChild {
  constructor(private auth: AuthService, private router: Router) {}

  canActivate(_route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean {
    return this.check(state.url);
  }

  canActivateChild(_route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean {
    return this.check(state.url);
  }

  private check(url: string): boolean {
    const user = this.auth.getCurrentUser();
    if (!user) {
      this.router.navigate(['/login']);
      return false;
    }
    if (user.role === 'ADMIN') return true;
    if (AUDIT_ONLY_ROLES.includes(user.role)) {
      if (url.split('?')[0] === ADMIN_AUDIT_PATH) return true;
      this.router.navigate([ADMIN_AUDIT_PATH]);
      return false;
    }
    this.router.navigate(['/dashboard']);
    return false;
  }
}
