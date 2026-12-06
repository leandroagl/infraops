import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { NotFoundException } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import { InfradocAssetsService } from '../infradoc-assets.service';
import { AccessProbeService } from './access-probe.service';

describe('AccessProbeService', () => {
  let service: AccessProbeService;
  let http: { get: jest.Mock };
  let assets: { getAsset: jest.Mock };

  const asset = (uri1: string | null, uri2: string | null) => ({
    asset_id: '2', asset_name: 'host1', asset_type: 'Server', asset_uri: uri1, asset_uri_2: uri2,
  });
  const res = (status: number) => of({ status, data: '', headers: {}, statusText: '', config: {} });
  const err = (code: string) => throwError(() => Object.assign(new Error(code), { code }));

  beforeEach(async () => {
    http = { get: jest.fn().mockReturnValue(res(200)) };
    assets = { getAsset: jest.fn().mockResolvedValue(asset('https://x:694', 'https://x:344')) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccessProbeService,
        { provide: HttpService, useValue: http },
        { provide: InfradocAssetsService, useValue: assets },
      ],
    }).compile();
    service = module.get(AccessProbeService);
  });

  it('prueba las URLs clasificadas del asset (BMC y VMware)', async () => {
    const result = await service.probeAsset(2);

    expect(assets.getAsset).toHaveBeenCalledWith(2);
    expect(result).toEqual([
      { kind: 'vmware', port: 344, reachable: true, ms: expect.any(Number) },
      { kind: 'bmc', port: 694, reachable: true, ms: expect.any(Number) },
    ]);
  });

  it('usa timeout 5000, sin redirects, acepta cualquier status y certificados autofirmados', async () => {
    await service.probeAsset(2);

    const config = http.get.mock.calls[0][1];
    expect(config.timeout).toBe(5000);
    expect(config.maxRedirects).toBe(0);
    expect(config.validateStatus(500)).toBe(true);
    expect(config.httpsAgent.options.rejectUnauthorized).toBe(false);
  });

  it.each([401, 302, 500])('HTTP %i cuenta como responde', async (status) => {
    http.get.mockReturnValue(res(status));
    const result = await service.probeAsset(2);
    expect(result.every((p) => p.reachable)).toBe(true);
  });

  it.each([
    ['ECONNABORTED', 'timeout'],
    ['ETIMEDOUT', 'timeout'],
    ['ECONNREFUSED', 'refused'],
    ['ENOTFOUND', 'dns'],
    ['EAI_AGAIN', 'dns'],
    ['EPROTO', 'tls'],
    ['ERR_TLS_CERT_ALTNAME_INVALID', 'tls'],
    ['ECONNRESET', 'other'],
  ])('error %s → no responde (%s)', async (code, error) => {
    http.get.mockReturnValue(err(code));
    const [first] = await service.probeAsset(2);
    expect(first).toEqual({ kind: 'vmware', port: 344, reachable: false, ms: null, error });
  });

  it('URL sin esquema se pide con https://', async () => {
    assets.getAsset.mockResolvedValue(asset('1.2.3.4:694', null));
    await service.probeAsset(2);
    expect(http.get).toHaveBeenCalledWith('https://1.2.3.4:694', expect.anything());
  });

  it('no prueba URLs sin clasificar', async () => {
    assets.getAsset.mockResolvedValue(asset(null, 'https://x:8006'));
    await expect(service.probeAsset(2)).resolves.toEqual([]);
    expect(http.get).not.toHaveBeenCalled();
  });

  it('asset inexistente → NotFoundException', async () => {
    assets.getAsset.mockResolvedValue(null);
    await expect(service.probeAsset(2)).rejects.toThrow(NotFoundException);
  });
});
