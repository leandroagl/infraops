import { Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { UserRole } from '../models/auth.models';
import { AuthService } from '../services/auth.service';

/** Quiénes ven Equipo: también lo usa el sidebar. */
export const TEAM_ROLES: UserRole[] = ['ADMIN', 'TL', 'COORDINATOR'];

@Injectable({ providedIn: 'root' })
export class TeamGuard implements CanActivate {
  constructor(private readonly auth: AuthService, private readonly router: Router) {}

  canActivate(): boolean {
    const user = this.auth.getCurrentUser();
    if (user && TEAM_ROLES.includes(user.role)) return true;
    this.router.navigate([user ? '/dashboard' : '/login']);
    return false;
  }
}
