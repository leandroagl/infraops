import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HttpClient, provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';
import { LoginResponse } from '../models/auth.models';

const API = environment.apiUrl;

const MOCK_RESPONSE: LoginResponse = {
  accessToken: 'eyJhbGciOiJIUzI1NiJ9.test.sig',
  mustChangePassword: false,
  user: {
    id: '550e8400-e29b-41d4-a716-446655440000',
    name: 'Pepe Admin',
    email: 'pepe@ondra.com.ar',
    role: 'ADMIN',
    avatarUrl: null,
  },
};

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;
  let router: Router;

  const login = (res: LoginResponse = MOCK_RESPONSE): void => {
    service.login('pepe@ondra.com.ar', '1234').subscribe();
    http.expectOne(`${API}/auth/login`).flush(res);
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
    imports: [RouterTestingModule],
    providers: [AuthService, provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()]
});
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  describe('isDisplay', () => {
    it('devuelve true cuando el usuario logueado tiene rol DISPLAY', () => {
      localStorage.setItem('user', JSON.stringify({ ...MOCK_RESPONSE.user, role: 'DISPLAY' }));
      expect(service.isDisplay()).toBeTrue();
    });

    it('devuelve false para otros roles o sin usuario', () => {
      expect(service.isDisplay()).toBeFalse();
      localStorage.setItem('user', JSON.stringify(MOCK_RESPONSE.user));
      expect(service.isDisplay()).toBeFalse();
    });
  });

  describe('login', () => {
    it('manda credenciales con withCredentials (para recibir la cookie del refresh)', () => {
      service.login('pepe@ondra.com.ar', '1234').subscribe(res => expect(res).toEqual(MOCK_RESPONSE));

      const req = http.expectOne(`${API}/auth/login`);
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBeTrue();
      expect(req.request.body).toEqual({ email: 'pepe@ondra.com.ar', password: '1234' });
      req.flush(MOCK_RESPONSE);
    });

    it('guarda el access token solo en memoria, nunca en localStorage', () => {
      login();

      expect(service.getToken()).toBe(MOCK_RESPONSE.accessToken);
      expect(localStorage.getItem('token')).toBeNull();
      expect(Object.values({ ...localStorage })).not.toContain(MOCK_RESPONSE.accessToken);
    });

    it('guarda el usuario en localStorage y lo emite', () => {
      login();

      expect(service.getCurrentUser()).toEqual(MOCK_RESPONSE.user);
      expect(service.isAuthenticated()).toBeTrue();
    });

    it('mustChangePassword queda en memoria', () => {
      login({ ...MOCK_RESPONSE, mustChangePassword: true });

      expect(service.mustChangePassword()).toBeTrue();
      expect(localStorage.getItem('mustChangePassword')).toBeNull();
      service.clearMustChangePassword();
      expect(service.mustChangePassword()).toBeFalse();
    });
  });

  describe('refresh', () => {
    it('POST /auth/refresh con withCredentials; actualiza token y usuario y devuelve el access', () => {
      const updated = { ...MOCK_RESPONSE, accessToken: 'new-access', user: { ...MOCK_RESPONSE.user, role: 'TL' as const } };
      let token: string | undefined;

      service.refresh().subscribe((t: string) => (token = t));
      const req = http.expectOne(`${API}/auth/refresh`);
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBeTrue();
      req.flush(updated);

      expect(token).toBe('new-access');
      expect(service.getToken()).toBe('new-access');
      expect(service.getCurrentUser()?.role).toBe('TL');
    });
  });

  describe('logout', () => {
    it('avisa al backend (revoca la cookie), limpia todo y va al login', () => {
      const navigate = spyOn(router, 'navigate');
      login();

      service.logout();

      const req = http.expectOne(`${API}/auth/logout`);
      expect(req.request.withCredentials).toBeTrue();
      req.flush(null, { status: 204, statusText: 'No Content' });
      expect(service.getToken()).toBeNull();
      expect(service.getCurrentUser()).toBeNull();
      expect(service.isAuthenticated()).toBeFalse();
      expect(navigate).toHaveBeenCalledWith(['/login']);
    });

    it('si el POST de logout falla, igual queda deslogueado', () => {
      spyOn(router, 'navigate');
      login();

      service.logout();
      http.expectOne(`${API}/auth/logout`).flush(null, { status: 0, statusText: 'Unknown Error' });

      expect(service.isAuthenticated()).toBeFalse();
    });

    it('user$ emite null', (done) => {
      spyOn(router, 'navigate');
      login();
      service.logout();
      http.expectOne(`${API}/auth/logout`).flush(null);

      service.user$.subscribe(user => {
        expect(user).toBeNull();
        done();
      });
    });
  });

  describe('clearSession', () => {
    it('limpia memoria y localStorage (incluidas claves viejas) sin request ni navegación', () => {
      const navigate = spyOn(router, 'navigate');
      login();
      localStorage.setItem('token', 'legacy');
      localStorage.setItem('mustChangePassword', 'false');

      service.clearSession();

      expect(service.getToken()).toBeNull();
      expect(localStorage.getItem('user')).toBeNull();
      expect(localStorage.getItem('token')).toBeNull();
      expect(localStorage.getItem('mustChangePassword')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('isAuthenticated', () => {
    it('false sin usuario guardado', () => {
      expect(service.isAuthenticated()).toBeFalse();
    });

    it('true con usuario guardado aunque el access todavía no esté (se renueva con el refresh)', () => {
      localStorage.setItem('user', JSON.stringify(MOCK_RESPONSE.user));
      expect(service.isAuthenticated()).toBeTrue();
      expect(service.getToken()).toBeNull();
    });
  });

  describe('changePassword', () => {
    it('POST con withCredentials y adopta la sesión nueva que devuelve el backend', () => {
      service.changePassword('old', 'newpass123').subscribe();

      const req = http.expectOne(`${API}/auth/change-password`);
      expect(req.request.withCredentials).toBeTrue();
      expect(req.request.body).toEqual({ currentPassword: 'old', newPassword: 'newpass123' });
      req.flush({ ...MOCK_RESPONSE, accessToken: 'after-change' });

      expect(service.getToken()).toBe('after-change');
      expect(service.mustChangePassword()).toBeFalse();
    });
  });

  describe('user$', () => {
    it('emite el usuario guardado al crear el servicio', (done) => {
      localStorage.setItem('user', JSON.stringify(MOCK_RESPONSE.user));
      const fresh = new AuthService(TestBed.inject(HttpClient), TestBed.inject(Router));
      fresh.user$.subscribe(user => {
        expect(user).toEqual(MOCK_RESPONSE.user);
        done();
      });
    });
  });

  describe('refreshCurrentUser', () => {
    it('actualiza localStorage y emite el usuario nuevo', (done) => {
      const updated = { ...MOCK_RESPONSE.user, name: 'Leandro', avatarUrl: '/avatars/uuid.jpg' };
      service.refreshCurrentUser(updated);

      service.user$.subscribe(user => {
        expect(user).toEqual(updated);
        expect(service.getCurrentUser()).toEqual(updated);
        done();
      });
    });
  });
});
