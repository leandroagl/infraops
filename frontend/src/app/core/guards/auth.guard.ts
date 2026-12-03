import { Injectable } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  CanActivate,
  CanActivateChild,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { AuthService } from '../services/auth.service';

@Injectable({ providedIn: 'root' })
export class AuthGuard implements CanActivate, CanActivateChild {
  constructor(private auth: AuthService, private router: Router) {}

  canActivate(): boolean {
    if (!this.auth.isAuthenticated()) {
      this.router.navigate(['/login']);
      return false;
    }
    if (this.auth.mustChangePassword()) {
      this.router.navigate(['/login/change-password']);
      return false;
    }
    return true;
  }

  // El rol DISPLAY (pantalla) solo puede ver el dashboard; cualquier otra ruta lo devuelve ahí.
  canActivateChild(_route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean | UrlTree {
    if (!this.auth.isDisplay() || state.url.startsWith('/dashboard')) return true;
    return this.router.parseUrl('/dashboard');
  }
}
