import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthUser, LoginResponse } from '../models/auth.models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly TOKEN_KEY            = 'token';
  private readonly USER_KEY             = 'user';
  private readonly MUST_CHANGE_PASS_KEY = 'mustChangePassword';

  private readonly currentUserSubject = new BehaviorSubject<AuthUser | null>(
    this.getCurrentUser(),
  );
  readonly user$: Observable<AuthUser | null> = this.currentUserSubject.asObservable();

  constructor(private http: HttpClient, private router: Router) {}

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/auth/login`, { email, password })
      .pipe(
        tap(res => {
          localStorage.setItem(this.TOKEN_KEY, res.accessToken);
          localStorage.setItem(this.USER_KEY, JSON.stringify(res.user));
          localStorage.setItem(this.MUST_CHANGE_PASS_KEY, String(res.mustChangePassword));
          this.currentUserSubject.next(res.user);
        }),
      );
  }

  logout(): void {
    this.currentUserSubject.next(null);
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
    localStorage.removeItem(this.MUST_CHANGE_PASS_KEY);
    this.router.navigate(['/login']);
  }

  isAuthenticated(): boolean { return !!this.getToken(); }

  isDisplay(): boolean { return this.getCurrentUser()?.role === 'DISPLAY'; }

  mustChangePassword(): boolean {
    return localStorage.getItem(this.MUST_CHANGE_PASS_KEY) === 'true';
  }

  clearMustChangePassword(): void {
    localStorage.setItem(this.MUST_CHANGE_PASS_KEY, 'false');
  }

  getToken(): string | null { return localStorage.getItem(this.TOKEN_KEY); }

  getCurrentUser(): AuthUser | null {
    const raw = localStorage.getItem(this.USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  }

  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.post<void>(`${environment.apiUrl}/auth/change-password`, {
      currentPassword,
      newPassword,
    });
  }

  refreshCurrentUser(user: AuthUser): void {
    localStorage.setItem(this.USER_KEY, JSON.stringify(user));
    this.currentUserSubject.next(user);
  }
}
