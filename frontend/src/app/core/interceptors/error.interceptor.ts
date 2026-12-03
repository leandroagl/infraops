import { Injectable } from '@angular/core';
import {
  HttpInterceptor,
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpErrorResponse,
} from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';

@Injectable()
export class ErrorInterceptor implements HttpInterceptor {
  constructor(private auth: AuthService) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(req).pipe(
      catchError((error: HttpErrorResponse) => {
        // Una pantalla (tele) nunca salta al login por su cuenta: el dashboard muestra
        // "sesión expirada" sobre los últimos datos y alguien la re-loguea a mano.
        if (error.status === 401 && !this.auth.isDisplay()) {
          this.auth.logout();
        }
        return throwError(() => error);
      }),
    );
  }
}
