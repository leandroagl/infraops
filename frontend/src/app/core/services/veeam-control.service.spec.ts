import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { VeeamControlService } from './veeam-control.service';
import { VeeamControl } from '../models/veeam-control.models';

describe('VeeamControlService', () => {
  let service: VeeamControlService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [VeeamControlService, provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(VeeamControlService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('get hace GET a /tasks/:id/veeam-control y devuelve el control', () => {
    const dto: VeeamControl = { servers: [], vmwareAvailable: false, hosts: [], infradocVms: [], restore: { cycle: 1, tested: [], last: null }, jobs: [], outsideVms: [], docMissing: [] };
    let result: VeeamControl | undefined;
    service.get('t-1').subscribe((r) => (result = r));

    const req = http.expectOne(`${environment.apiUrl}/tasks/t-1/veeam-control`);
    expect(req.request.method).toBe('GET');
    req.flush(dto);
    expect(result).toEqual(dto);
  });
});
