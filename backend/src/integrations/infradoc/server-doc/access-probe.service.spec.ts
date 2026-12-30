import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as dns from 'dns';
import { of, throwError } from 'rxjs';
import { InfradocAssetsService } from '../infradoc-assets.service';
import { AccessProbeService } from './access-probe.service';

jest.mock('dns', () => ({ promises: { lookup: jest.fn() } }));
const lookup = dns.promises.lookup as unknown as jest.Mock;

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

  describe('probeRouterAsset', () => {
    const haRouter = (o: Record<string, unknown> = {}) => ({
      asset_id: '15',
      asset_name: 'RT-MASTER',
      asset_type: 'Firewall/Router',
      asset_make: 'Mikrotik',
      asset_uri: 'cli-master.ddns.net',
      asset_uri_2: null,
      tags: [{ tag_name: 'HA Master' }],
      ...o,
    });

    beforeEach(() => {
      lookup.mockReset().mockResolvedValue({ address: '181.1.1.10', family: 4 });
      assets.getAsset.mockResolvedValue(haRouter());
    });

    it('responde → reachable con IP resuelta del CNAME', async () => {
      const result = await service.probeRouterAsset(15);

      expect(assets.getAsset).toHaveBeenCalledWith(15);
      expect(lookup).toHaveBeenCalledWith('cli-master.ddns.net');
      expect(http.get.mock.calls[0][0]).toBe('https://cli-master.ddns.net');
      expect(result).toEqual({ assetId: 15, reachable: true, ms: expect.any(Number), resolvedIp: '181.1.1.10' });
    });

    it('usa las mismas opciones que el probe de servidores', async () => {
      await service.probeRouterAsset(15);

      const config = http.get.mock.calls[0][1];
      expect(config.timeout).toBe(5000);
      expect(config.maxRedirects).toBe(0);
      expect(config.httpsAgent.options.rejectUnauthorized).toBe(false);
    });

    it('DNS falla → error dns sin hacer GET', async () => {
      lookup.mockRejectedValue(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }));

      const result = await service.probeRouterAsset(15);

      expect(result).toEqual({ assetId: 15, reachable: false, ms: null, resolvedIp: null, error: 'dns' });
      expect(http.get).not.toHaveBeenCalled();
    });

    it('timeout → error timeout con la IP resuelta', async () => {
      http.get.mockReturnValue(err('ECONNABORTED'));

      const result = await service.probeRouterAsset(15);

      expect(result).toEqual({ assetId: 15, reachable: false, ms: null, resolvedIp: '181.1.1.10', error: 'timeout' });
    });

    it('URL con esquema y path → hostname correcto', async () => {
      assets.getAsset.mockResolvedValue(haRouter({ asset_uri: 'https://cli-backup.ddns.net:8443/webfig' }));

      await service.probeRouterAsset(15);

      expect(lookup).toHaveBeenCalledWith('cli-backup.ddns.net');
      expect(http.get.mock.calls[0][0]).toBe('https://cli-backup.ddns.net:8443/webfig');
    });

    it('asset sin tag HA → BadRequestException', async () => {
      assets.getAsset.mockResolvedValue(haRouter({ tags: [] }));
      await expect(service.probeRouterAsset(15)).rejects.toThrow(BadRequestException);
    });

    it('router HA sin URL → BadRequestException', async () => {
      assets.getAsset.mockResolvedValue(haRouter({ asset_uri: null }));
      await expect(service.probeRouterAsset(15)).rejects.toThrow(BadRequestException);
    });

    it('asset inexistente → NotFoundException', async () => {
      assets.getAsset.mockResolvedValue(null);
      await expect(service.probeRouterAsset(15)).rejects.toThrow(NotFoundException);
    });
  });

  describe('probeNasAsset', () => {
    const nas = (o: Record<string, unknown> = {}) => ({
      asset_id: '7', asset_name: 'NAS-ACME', asset_type: 'NAS', asset_make: 'QNAP',
      asset_uri: 'nas.ddns.net:808', asset_uri_2: null, ...o,
    });

    it('prueba la URL del NAS con https y devuelve el puerto', async () => {
      assets.getAsset.mockResolvedValue(nas());
      const result = await service.probeNasAsset(7);

      expect(http.get.mock.calls[0][0]).toBe('https://nas.ddns.net:808');
      expect(result).toEqual({ assetId: 7, port: 808, reachable: true, ms: expect.any(Number) });
    });

    it('acepta un Server de marca QNAP', async () => {
      assets.getAsset.mockResolvedValue(nas({ asset_type: 'Server' }));
      await expect(service.probeNasAsset(7)).resolves.toEqual(expect.objectContaining({ reachable: true }));
    });

    it('timeout → no responde', async () => {
      assets.getAsset.mockResolvedValue(nas());
      http.get.mockReturnValue(err('ECONNABORTED'));
      await expect(service.probeNasAsset(7)).resolves.toEqual({
        assetId: 7, port: 808, reachable: false, ms: null, error: 'timeout',
      });
    });

    it('rechaza un asset que no es NAS', async () => {
      assets.getAsset.mockResolvedValue(nas({ asset_type: 'Server', asset_make: 'Dell' }));
      await expect(service.probeNasAsset(7)).rejects.toThrow(BadRequestException);
    });

    it('rechaza un NAS sin URL', async () => {
      assets.getAsset.mockResolvedValue(nas({ asset_uri: null }));
      await expect(service.probeNasAsset(7)).rejects.toThrow(BadRequestException);
    });

    it('asset inexistente → NotFoundException', async () => {
      assets.getAsset.mockResolvedValue(null);
      await expect(service.probeNasAsset(7)).rejects.toThrow(NotFoundException);
    });
  });
});
