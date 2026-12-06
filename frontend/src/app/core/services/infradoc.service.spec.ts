import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { InfradocService } from './infradoc.service';

describe('InfradocService — ficha de servidores', () => {
  let service: InfradocService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [InfradocService, provideHttpClient(), provideHttpClientTesting()],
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
});
