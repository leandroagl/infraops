import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthUser, LoginResponse } from '../models/auth.models';

/**
 * Sesión: access token corto SOLO en memoria (un XSS no se lleva nada que dure) + refresh en cookie
 * HttpOnly que maneja el backend. Al recargar la página, initAuth pide un access nuevo con el refresh.
 * El usuario sí va a localStorage: no es secreto y permite pintar el shell antes del refresh.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly USER_KEY = 'user';
  /** Claves de versiones anteriores (token en localStorage): se borran al limpiar. */
  private readonly LEGACY_KEYS = ['token', 'mustChangePassword'];
  private readonly authUrl = `${environment.apiUrl}/auth`;

  private accessToken: string | null = null;
  private mustChange = false;

  private readonly currentUserSubject = new BehaviorSubject<AuthUser | null>(
    this.getCurrentUser(),
  );
  readonly user$: Observable<AuthUser | null> = this.currentUserSubject.asObservable();

  constructor(private http: HttpClient, private router: Router) {}

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${this.authUrl}/login`, { email, password }, { withCredentials: true })
      .pipe(tap(res => this.setSession(res)));
  }

  /** Access nuevo a partir de la cookie del refresh. Devuelve el token. */
  refresh(): Observable<string> {
    return this.http
      .post<LoginResponse>(`${this.authUrl}/refresh`, {}, { withCredentials: true })
      .pipe(
        tap(res => this.setSession(res)),
        map(res => res.accessToken),
      );
  }

  /** Cierra la sesión de este dispositivo (el backend revoca la cookie) y va al login. */
  logout(): void {
    this.http.post<void>(`${this.authUrl}/logout`, {}, { withCredentials: true }).subscribe({ error: () => undefined });
    this.clearSession();
    this.router.navigate(['/login']);
  }

  /** Limpia el estado local sin pedir nada ni navegar (sesión muerta detectada). */
  clearSession(): void {
    this.accessToken = null;
    this.mustChange = false;
    localStorage.removeItem(this.USER_KEY);
    this.LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
    this.currentUserSubject.next(null);
  }

  /** Hay sesión (renovable con el refresh), aunque el access todavía no esté en memoria. */
  isAuthenticated(): boolean { return !!this.getCurrentUser(); }

  isDisplay(): boolean { return this.getCurrentUser()?.role === 'DISPLAY'; }

  mustChangePassword(): boolean { return this.mustChange; }

  clearMustChangePassword(): void { this.mustChange = false; }

  getToken(): string | null { return this.accessToken; }

  getCurrentUser(): AuthUser | null {
    const raw = localStorage.getItem(this.USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  }

  /** El backend cierra las demás sesiones y devuelve una nueva para este dispositivo. */
  changePassword(currentPassword: string, newPassword: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(
        `${this.authUrl}/change-password`,
        { currentPassword, newPassword },
        { withCredentials: true },
      )
      .pipe(tap(res => this.setSession(res)));
  }

  refreshCurrentUser(user: AuthUser): void {
    localStorage.setItem(this.USER_KEY, JSON.stringify(user));
    this.currentUserSubject.next(user);
  }

  private setSession(res: LoginResponse): void {
    this.accessToken = res.accessToken;
    this.mustChange = res.mustChangePassword;
    this.refreshCurrentUser(res.user);
  }
}
