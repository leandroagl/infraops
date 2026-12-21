import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { AuditLogsService } from './audit-logs.service';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';

describe('AuditLogsService', () => {
  let service: AuditLogsService;
  let http: HttpTestingController;
  const BASE = `${environment.apiUrl}/audit-logs`;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [], providers: [provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()] });
    service = TestBed.inject(AuditLogsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('list manda filtros y paginación como query params (omite vacíos)', () => {
    service.list({ action: 'LOGIN', from: '2026-12-01', userId: undefined }, 2, 50).subscribe();

    const req = http.expectOne(r => r.url === BASE);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('action')).toBe('LOGIN');
    expect(req.request.params.get('from')).toBe('2026-12-01');
    expect(req.request.params.has('userId')).toBeFalse();
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('limit')).toBe('50');
    req.flush({ items: [], total: 0, summary: { total: 0, loginsOk: 0, loginsFailed: 0, activeUsers: 0 } });
  });

  it('suspiciousIps hace GET /audit-logs/suspicious-ips', () => {
    service.suspiciousIps().subscribe();
    const req = http.expectOne(`${BASE}/suspicious-ips`);
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('exportCsv pide un blob con los filtros', () => {
    service.exportCsv({ result: 'OK' }).subscribe((b: Blob) => expect(b instanceof Blob).toBeTrue());
    const req = http.expectOne(r => r.url === `${BASE}/export.csv`);
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.get('result')).toBe('OK');
    req.flush(new Blob(['fecha']));
  });

  it('purge hace DELETE con before', () => {
    service.purge('2026-11-01').subscribe((r: { deleted: number }) => expect(r.deleted).toBe(3));
    const req = http.expectOne(r => r.url === BASE && r.method === 'DELETE');
    expect(req.request.params.get('before')).toBe('2026-11-01');
    req.flush({ deleted: 3 });
  });
});
