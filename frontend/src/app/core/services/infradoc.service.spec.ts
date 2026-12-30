import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { InfradocService } from './infradoc.service';

describe('InfradocService — ficha de servidores', () => {
  let service: InfradocService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [InfradocService, provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(InfradocService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getServerDoc hace GET a /infradoc/clients/:id/server-doc', () => {
    let result: unknown;
    service.getServerDoc('c-1').subscribe((r: unknown) => (result = r));

    const req = http.expectOne(`${environment.apiUrl}/infradoc/clients/c-1/server-doc`);
    expect(req.request.method).toBe('GET');
    req.flush([{ assetId: 2 }]);
    expect(result).toEqual([{ assetId: 2 }]);
  });

  it('probeAccess hace POST a /infradoc/assets/:id/probe-access sin URL en el body', () => {
    service.probeAccess(2).subscribe();

    const req = http.expectOne(`${environment.apiUrl}/infradoc/assets/2/probe-access`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush([]);
  });

  it('getRouterDoc hace GET a /infradoc/clients/:id/router-doc', () => {
    let result: unknown;
    service.getRouterDoc('c-1').subscribe((r: unknown) => (result = r));

    const req = http.expectOne(`${environment.apiUrl}/infradoc/clients/c-1/router-doc`);
    expect(req.request.method).toBe('GET');
    req.flush({ routers: [], haPairs: [] });
    expect(result).toEqual({ routers: [], haPairs: [] });
  });

  it('probeRouterAccess hace POST a /infradoc/assets/:id/probe-router-access sin URL en el body', () => {
    service.probeRouterAccess(15).subscribe();

    const req = http.expectOne(`${environment.apiUrl}/infradoc/assets/15/probe-router-access`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush({ assetId: 15, reachable: true, ms: 10, resolvedIp: '1.1.1.1' });
  });

  it('getNasDoc hace GET a /infradoc/clients/:id/nas-doc', () => {
    let result: unknown;
    service.getNasDoc('c-1').subscribe((r: unknown) => (result = r));

    const req = http.expectOne(`${environment.apiUrl}/infradoc/clients/c-1/nas-doc`);
    expect(req.request.method).toBe('GET');
    req.flush([]);
    expect(result).toEqual([]);
  });

  it('probeNasAccess hace POST a /infradoc/assets/:id/probe-nas-access sin URL en el body', () => {
    service.probeNasAccess(7).subscribe();

    const req = http.expectOne(`${environment.apiUrl}/infradoc/assets/7/probe-nas-access`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush({ assetId: 7, port: 808, reachable: true, ms: 10 });
  });
});
