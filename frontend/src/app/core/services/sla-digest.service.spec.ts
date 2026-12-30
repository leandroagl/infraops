import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { SlaDigestService } from './sla-digest.service';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';

describe('SlaDigestService', () => {
  let service: SlaDigestService;
  let http: HttpTestingController;
  const BASE = `${environment.apiUrl}/sla-digest`;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [], providers: [provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()] });
    service = TestBed.inject(SlaDigestService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getConfig hace GET /sla-digest', () => {
    service.getConfig().subscribe();
    const req = http.expectOne(BASE);
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it('updateConfig hace PATCH /sla-digest con el parche', () => {
    service.updateConfig({ enabled: false }).subscribe();
    const req = http.expectOne(BASE);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ enabled: false });
    req.flush({});
  });

  it('sendNow hace POST /sla-digest/send-now', () => {
    service.sendNow().subscribe();
    const req = http.expectOne(`${BASE}/send-now`);
    expect(req.request.method).toBe('POST');
    req.flush({ sent: 0, failed: 0, mailed: 0 });
  });
});
