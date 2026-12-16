import { Injectable } from '@angular/core';
import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
} from '@angular/common/http';
import { Observable, catchError, finalize, shareReplay, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

/** Endpoints de auth: un 401 acá es la respuesta en sí, no un access vencido. */
const AUTH_ENDPOINT = /\/auth\/(login|refresh|logout)$/;

/**
 * Pone el Bearer y, ante un 401, renueva el access con el refresh (cookie) y reintenta UNA vez.
 * Varios 401 a la vez comparten un único refresh en vuelo.
 */
@Injectable()
export class JwtInterceptor implements HttpInterceptor {
  private refresh$: Observable<string> | null = null;

  constructor(private auth: AuthService) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(this.withToken(req, this.auth.getToken())).pipe(
      catchError((err: unknown) => {
        if (!this.shouldRefresh(req, err)) return throwError(() => err);

        return this.refreshOnce().pipe(
          catchError((refreshErr: unknown) => {
            this.onRefreshFailed(refreshErr);
            return throwError(() => err);
          }),
          // El reintento no vuelve a pasar por este interceptor: un segundo 401 llega tal cual.
          switchMap(token => next.handle(this.withToken(req, token))),
        );
      }),
    );
  }

  private shouldRefresh(req: HttpRequest<unknown>, err: unknown): boolean {
    return (
      err instanceof HttpErrorResponse &&
      err.status === 401 &&
      !AUTH_ENDPOINT.test(req.url) &&
      !!this.auth.getCurrentUser()
    );
  }

  private refreshOnce(): Observable<string> {
    if (!this.refresh$) {
      this.refresh$ = this.auth.refresh().pipe(
        finalize(() => (this.refresh$ = null)),
        shareReplay(1),
      );
    }
    return this.refresh$;
  }

  /**
   * 401 del refresh = la sesión murió → login. La tele (DISPLAY) no salta sola: el dashboard
   * muestra "Sesión expirada" sobre los últimos datos. Un error de red no desloguea a nadie.
   */
  private onRefreshFailed(err: unknown): void {
    if (err instanceof HttpErrorResponse && err.status === 401 && !this.auth.isDisplay()) {
      this.auth.logout();
    }
  }

  private withToken(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
    return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  }
}
