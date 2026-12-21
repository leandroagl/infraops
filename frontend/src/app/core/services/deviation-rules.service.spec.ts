import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DeviationRulesService } from './deviation-rules.service';
import { AvailableDeviationSignal, DeviationCatalogGroup } from '../models/deviation-rule.models';
import { environment } from '../../../environments/environment';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';

describe('DeviationRulesService', () => {
  let service: DeviationRulesService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/deviation-rules`;

  beforeEach(() => {
    TestBed.configureTestingModule({
    imports: [],
    providers: [DeviationRulesService, provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()]
});
    service = TestBed.inject(DeviationRulesService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('getAvailableSignals hace GET a /deviation-rules/signals', () => {
    const mock: AvailableDeviationSignal[] = [
      { taskType: 'QNAP_MAINTENANCE', key: 'maxUsedSpacePct', label: '% usado', valueType: 'number' },
    ];
    service.getAvailableSignals().subscribe(r => expect(r).toEqual(mock));
    http.expectOne(`${base}/signals`).flush(mock);
  });

  it('getCatalog hace GET a /deviation-rules/catalog', () => {
    const mock: DeviationCatalogGroup[] = [];
    service.getCatalog().subscribe(r => expect(r).toEqual(mock));
    const req = http.expectOne(`${base}/catalog`);
    expect(req.request.method).toBe('GET');
    req.flush(mock);
  });

  it('upsertRule hace PUT a /deviation-rules/:taskType/:signalKey', () => {
    service.upsertRule('QNAP_MAINTENANCE', 'maxUsedSpacePct', { thresholdNumber: 85 }).subscribe();
    const req = http.expectOne(`${base}/QNAP_MAINTENANCE/maxUsedSpacePct`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ thresholdNumber: 85 });
    req.flush({});
  });

  it('updateTypeTags hace PUT a /deviation-rules/types/:taskType/tags', () => {
    service.updateTypeTags('QNAP_MAINTENANCE', [16]).subscribe();
    const req = http.expectOne(`${base}/types/QNAP_MAINTENANCE/tags`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ tagIds: [16] });
    req.flush({});
  });

  it('createOverride hace POST a /deviation-rules/:taskType/:signalKey/overrides', () => {
    const payload = { clientId: 'c1', enabled: true, thresholdNumber: 92 };
    service.createOverride('QNAP_MAINTENANCE', 'maxUsedSpacePct', payload).subscribe();
    const req = http.expectOne(`${base}/QNAP_MAINTENANCE/maxUsedSpacePct/overrides`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({});
  });

  it('updateOverride hace PATCH a /deviation-rules/overrides/:id', () => {
    service.updateOverride('abc', { enabled: false }).subscribe();
    const req = http.expectOne(`${base}/overrides/abc`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ enabled: false });
    req.flush({});
  });

  it('removeOverride hace DELETE a /deviation-rules/overrides/:id', () => {
    service.removeOverride('abc').subscribe();
    const req = http.expectOne(`${base}/overrides/abc`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });
});
