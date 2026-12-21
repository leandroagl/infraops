import { of } from 'rxjs';
import { VmwareApiService } from './vmware-api.service';

describe('VmwareApiService', () => {
  let service: VmwareApiService;
  let mockHttp: { post: jasmine.Spy };

  beforeEach(() => {
    mockHttp = { post: jasmine.createSpy('post') };
    service = new VmwareApiService(mockHttp as any);
  });

  it('llama a POST /integrations/vmware/assets/:assetId/health-check sin mandar URL', () => {
    mockHttp.post.and.returnValue(of({ host: { name: 'esxi01' } }));
    service.healthCheck(42).subscribe();
    expect(mockHttp.post).toHaveBeenCalledWith(
      jasmine.stringMatching(/\/integrations\/vmware\/assets\/42\/health-check$/),
      {},
    );
  });

  it('retorna el Observable del HttpClient directamente', (done) => {
    const mockResult = { host: { name: 'esxi01' } };
    mockHttp.post.and.returnValue(of(mockResult));
    service.healthCheck(42).subscribe((result: any) => {
      expect(result).toEqual(mockResult);
      done();
    });
  });
});
