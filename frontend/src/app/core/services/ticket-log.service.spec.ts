import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { TicketLogService } from './ticket-log.service';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';

describe('TicketLogService', () => {
  let service: TicketLogService;
  let http: HttpTestingController;
  const BASE = `${environment.apiUrl}/ticket-log`;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [], providers: [provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()] });
    service = TestBed.inject(TicketLogService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('list manda filtros y paginación como query params (omite vacíos)', () => {
    service.list({ source: 'BACKUP', from: '2026-12-01', clientId: undefined }, 2, 50).subscribe();

    const req = http.expectOne(r => r.url === BASE);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('source')).toBe('BACKUP');
    expect(req.request.params.get('from')).toBe('2026-12-01');
    expect(req.request.params.has('clientId')).toBeFalse();
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('limit')).toBe('50');
    req.flush({ items: [], total: 0, summary: null });
  });

  it('openers hace GET /ticket-log/openers', () => {
    service.openers().subscribe();
    const req = http.expectOne(`${BASE}/openers`);
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('exportCsv pide un blob con los filtros', () => {
    service.exportCsv({ trigger: 'AUTO' }).subscribe((b: Blob) => expect(b instanceof Blob).toBeTrue());
    const req = http.expectOne(r => r.url === `${BASE}/export.csv`);
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.get('trigger')).toBe('AUTO');
    req.flush(new Blob(['fecha']));
  });
});
