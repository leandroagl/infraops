import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HTTP_INTERCEPTORS, HttpClient, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { JwtInterceptor } from './jwt.interceptor';
import { AuthService } from '../services/auth.service';
import { environment } from '../../../environments/environment';

const API = environment.apiUrl;
const UNAUTHORIZED = { status: 401, statusText: 'Unauthorized' };

describe('JwtInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: jasmine.SpyObj<AuthService>;
  let token: string | null;

  beforeEach(() => {
    token = 'old-token';
    auth = jasmine.createSpyObj('AuthService', ['getToken', 'refresh', 'logout', 'isDisplay', 'getCurrentUser']);
    auth.getToken.and.callFake(() => token);
    auth.isDisplay.and.returnValue(false);
    auth.getCurrentUser.and.returnValue({ id: 'u1' } as never);
    auth.refresh.and.callFake(() => {
      token = 'new-token';
      return of('new-token');
    });

    TestBed.configureTestingModule({
    imports: [],
    providers: [
        { provide: AuthService, useValue: auth },
        { provide: HTTP_INTERCEPTORS, useClass: JwtInterceptor, multi: true },
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
    ]
});
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('agrega el Bearer si hay token en memoria', () => {
    http.get(`${API}/tasks`).subscribe();
    const req = httpMock.expectOne(`${API}/tasks`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer old-token');
    req.flush([]);
  });

  it('sin token no agrega header', () => {
    token = null;
    http.get(`${API}/tasks`).subscribe();
    const req = httpMock.expectOne(`${API}/tasks`);
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush([]);
  });

  it('401 → un refresh y reintenta la request con el token nuevo', () => {
    let body: unknown;
    http.get(`${API}/tasks`).subscribe(b => (body = b));

    httpMock.expectOne(`${API}/tasks`).flush(null, UNAUTHORIZED);
    const retry = httpMock.expectOne(`${API}/tasks`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new-token');
    retry.flush(['ok']);

    expect(auth.refresh).toHaveBeenCalledTimes(1);
    expect(body).toEqual(['ok']);
  });

  it('dos 401 simultáneos → un solo refresh y ambos reintentan', () => {
    const refresh$ = new Subject<string>();
    auth.refresh.and.returnValue(refresh$);

    http.get(`${API}/a`).subscribe();
    http.get(`${API}/b`).subscribe();
    httpMock.expectOne(`${API}/a`).flush(null, UNAUTHORIZED);
    httpMock.expectOne(`${API}/b`).flush(null, UNAUTHORIZED);

    token = 'new-token';
    refresh$.next('new-token');
    refresh$.complete();

    expect(auth.refresh).toHaveBeenCalledTimes(1);
    httpMock.expectOne(`${API}/a`).flush({});
    httpMock.expectOne(`${API}/b`).flush({});
  });

  it('un refresh terminado no se reusa: un 401 posterior hace otro refresh', () => {
    http.get(`${API}/a`).subscribe();
    httpMock.expectOne(`${API}/a`).flush(null, UNAUTHORIZED);
    httpMock.expectOne(`${API}/a`).flush({});

    http.get(`${API}/b`).subscribe();
    httpMock.expectOne(`${API}/b`).flush(null, UNAUTHORIZED);
    httpMock.expectOne(`${API}/b`).flush({});

    expect(auth.refresh).toHaveBeenCalledTimes(2);
  });

  it('si el reintento vuelve a dar 401 no hay segundo refresh', () => {
    let error: HttpErrorResponse | undefined;
    http.get(`${API}/tasks`).subscribe({ error: e => (error = e) });

    httpMock.expectOne(`${API}/tasks`).flush(null, UNAUTHORIZED);
    httpMock.expectOne(`${API}/tasks`).flush(null, UNAUTHORIZED);

    expect(auth.refresh).toHaveBeenCalledTimes(1);
    expect(error?.status).toBe(401);
  });

  it('401 en /auth/login, /auth/refresh o /auth/logout no intenta refresh', () => {
    for (const path of ['login', 'refresh', 'logout']) {
      http.post(`${API}/auth/${path}`, {}).subscribe({ error: () => undefined });
      httpMock.expectOne(`${API}/auth/${path}`).flush(null, UNAUTHORIZED);
    }
    expect(auth.refresh).not.toHaveBeenCalled();
  });

  it('sin sesión (no hay usuario) un 401 no intenta refresh', () => {
    auth.getCurrentUser.and.returnValue(null);
    http.get(`${API}/tasks`).subscribe({ error: () => undefined });
    httpMock.expectOne(`${API}/tasks`).flush(null, UNAUTHORIZED);
    expect(auth.refresh).not.toHaveBeenCalled();
  });

  it('refresh rechazado (401) → logout y la request original falla con 401', () => {
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    let error: HttpErrorResponse | undefined;

    http.get(`${API}/tasks`).subscribe({ error: e => (error = e) });
    httpMock.expectOne(`${API}/tasks`).flush(null, UNAUTHORIZED);

    expect(auth.logout).toHaveBeenCalled();
    expect(error?.status).toBe(401);
  });

  it('DISPLAY con refresh rechazado: no hace logout (el dashboard muestra "Sesión expirada")', () => {
    auth.isDisplay.and.returnValue(true);
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    let error: HttpErrorResponse | undefined;

    http.get(`${API}/dashboard/stats`).subscribe({ error: e => (error = e) });
    httpMock.expectOne(`${API}/dashboard/stats`).flush(null, UNAUTHORIZED);

    expect(auth.logout).not.toHaveBeenCalled();
    expect(error?.status).toBe(401);
  });

  it('refresh que falla por red (status 0) no desloguea: se reintentará en el próximo 401', () => {
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

    http.get(`${API}/tasks`).subscribe({ error: () => undefined });
    httpMock.expectOne(`${API}/tasks`).flush(null, UNAUTHORIZED);

    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('errores que no son 401 pasan sin tocar nada', () => {
    let error: HttpErrorResponse | undefined;
    http.get(`${API}/tasks`).subscribe({ error: e => (error = e) });
    httpMock.expectOne(`${API}/tasks`).flush(null, { status: 500, statusText: 'Error' });

    expect(error?.status).toBe(500);
    expect(auth.refresh).not.toHaveBeenCalled();
  });
});
