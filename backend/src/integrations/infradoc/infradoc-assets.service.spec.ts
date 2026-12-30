import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { tlsAgent } from '../../common/http/tls-agent';
import { ServiceUnavailableException } from '@nestjs/common';
import { AxiosHeaders, AxiosResponse } from 'axios';
import { of } from 'rxjs';
import { InfradocAssetsService } from './infradoc-assets.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

describe('InfradocAssetsService', () => {
  let service: InfradocAssetsService;
  let httpService: { get: jest.Mock };
  let integrationConfigService: { getInfraDocConfigDecrypted: jest.Mock };

  const makeRawAsset = (override: Record<string, unknown> = {}) => ({
    asset_id: '101',
    asset_name: 'SRV-DC01',
    asset_type: 'Server',
    asset_ip: '10.0.1.5',
    asset_os: 'Windows Server 2019',
    asset_model: 'Dell PowerEdge R640',
    asset_archived_at: null,
    ...override,
  });

  const axiosRes = (data: object): AxiosResponse => ({
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

  beforeEach(async () => {
    httpService = { get: jest.fn() };
    integrationConfigService = {
      getInfraDocConfigDecrypted: jest.fn().mockResolvedValue({ url: 'http://infradoc.test', apiKey: 'test-api-key' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InfradocAssetsService,
        { provide: HttpService, useValue: httpService },
        { provide: IntegrationConfigService, useValue: integrationConfigService },
      ],
    }).compile();

    service = module.get<InfradocAssetsService>(InfradocAssetsService);
  });

  it('todas las lecturas usan el agente TLS según la config de InfraDoc', async () => {
    integrationConfigService.getInfraDocConfigDecrypted.mockResolvedValue({ url: 'https://doc', apiKey: 'k', rejectUnauthorized: true });
    httpService.get.mockReturnValue(of(axiosRes({ success: 'True', count: 0, data: [] })));

    await service.getAssets(1);
    await service.getAsset(1);
    await service.getInterfaces(1);
    await service.getNetworks(1);

    const agents = httpService.get.mock.calls.map(([, opts]) => opts.httpsAgent);
    expect(agents).toEqual([tlsAgent(true), tlsAgent(true), tlsAgent(true), tlsAgent(true)]);
  });

  it('devuelve los assets crudos de ITFlow para el cliente', async () => {
    httpService.get.mockReturnValue(
      of(axiosRes({ success: 'True', count: 1, data: [makeRawAsset()] })),
    );

    const result = await service.getAssets(42);

    expect(result).toHaveLength(1);
    expect(result[0].asset_id).toBe('101');
    expect(result[0].asset_name).toBe('SRV-DC01');
    expect(result[0].asset_type).toBe('Server');
  });

  it('llama al endpoint correcto con client_id y api_key', async () => {
    httpService.get.mockReturnValue(
      of(axiosRes({ success: 'True', count: 0, data: [] })),
    );

    await service.getAssets(42);

    expect(httpService.get).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/assets/read.php'),
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-API-Key': 'test-api-key' }),
        params: expect.objectContaining({ client_id: 42 }),
      }),
    );
    const [, opts] = httpService.get.mock.calls[0];
    expect(opts.params?.api_key).toBeUndefined();
  });

  it('lanza ServiceUnavailableException cuando InfraDoc devuelve success False', async () => {
    httpService.get.mockReturnValue(
      of(axiosRes({ success: 'False', message: 'Auth failed' })),
    );

    await expect(service.getAssets(42)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('devuelve array vacío cuando el cliente no tiene assets', async () => {
    httpService.get.mockReturnValue(
      of(axiosRes({ success: 'True', count: 0, data: [] })),
    );

    const result = await service.getAssets(42);

    expect(result).toEqual([]);
  });

  it('lanza Error con mensaje descriptivo cuando la config de InfraDoc no está configurada', async () => {
    integrationConfigService.getInfraDocConfigDecrypted.mockResolvedValue({ url: '', apiKey: '' });

    await expect(service.getAssets(42)).rejects.toThrow(
      'URL y API key de InfraDoc no configuradas',
    );
    expect(httpService.get).not.toHaveBeenCalled();
  });

  it('lanza Error cuando url está presente pero apiKey está vacío', async () => {
    integrationConfigService.getInfraDocConfigDecrypted.mockResolvedValue({ url: 'http://infradoc.test', apiKey: '' });

    await expect(service.getAssets(42)).rejects.toThrow(
      'URL y API key de InfraDoc no configuradas',
    );
    expect(httpService.get).not.toHaveBeenCalled();
  });

  it('devuelve array vacío cuando la respuesta devuelve data no-array', async () => {
    httpService.get.mockReturnValue(
      of(axiosRes({ success: 'True', count: 0, data: null })),
    );

    const result = await service.getAssets(42);

    expect(result).toEqual([]);
  });

  it('excluye assets con asset_archived_at no nulo', async () => {
    httpService.get.mockReturnValue(
      of(axiosRes({
        success: 'True', count: 2,
        data: [
          makeRawAsset({ asset_id: '101', asset_archived_at: null }),
          makeRawAsset({ asset_id: '102', asset_archived_at: '2026-07-30 09:01:19' }),
        ],
      })),
    );

    const result = await service.getAssets(42);

    expect(result).toHaveLength(1);
    expect(result[0].asset_id).toBe('101');
  });

  it('propaga asset_uri y asset_uri_2 desde la respuesta de InfraDoc', async () => {
    httpService.get.mockReturnValue(
      of(axiosRes({
        success: 'True', count: 1,
        data: [makeRawAsset({ asset_uri: 'https://esxi.cliente.com:344', asset_uri_2: null })],
      })),
    );
    const result = await service.getAssets(42);
    expect(result[0].asset_uri).toBe('https://esxi.cliente.com:344');
    expect(result[0].asset_uri_2).toBeNull();
  });

  describe('getAsset', () => {
    it('busca por asset_id y devuelve el asset', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'True', count: 1, data: [makeRawAsset()] })));

      const result = await service.getAsset(101);

      expect(result?.asset_id).toBe('101');
      expect(httpService.get).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/assets/read.php'),
        expect.objectContaining({ params: expect.objectContaining({ asset_id: 101 }) }),
      );
    });

    it('devuelve null si InfraDoc responde No resource', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'False', message: 'No resource (for this client)' })));

      await expect(service.getAsset(101)).resolves.toBeNull();
    });

    it('devuelve null si el asset está archivado', async () => {
      httpService.get.mockReturnValue(
        of(axiosRes({ success: 'True', count: 1, data: [makeRawAsset({ asset_archived_at: '2026-07-30 09:01:19' })] })),
      );

      await expect(service.getAsset(101)).resolves.toBeNull();
    });

    it('lanza ServiceUnavailableException ante otro error', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'False', message: 'Boom' })));

      await expect(service.getAsset(101)).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('getInterfaces', () => {
    it('llama a asset_interfaces/read.php con asset_id y header X-API-Key', async () => {
      const ifaces = [
        { interface_id: '2', interface_name: 'vmk0', interface_ip: '192.168.0.104', interface_primary: '1' },
        { interface_id: '3', interface_name: 'ILO', interface_ip: '192.168.0.105', interface_primary: '0' },
      ];
      httpService.get.mockReturnValue(of(axiosRes({ success: 'True', count: 2, data: ifaces })));

      const result = await service.getInterfaces(2);

      expect(result).toEqual(ifaces);
      expect(httpService.get).toHaveBeenCalledWith(
        'http://infradoc.test/api/v1/asset_interfaces/read.php',
        expect.objectContaining({
          headers: { 'X-API-Key': 'test-api-key' },
          params: expect.objectContaining({ asset_id: 2 }),
        }),
      );
    });

    it('devuelve array vacío cuando InfraDoc responde No resource', async () => {
      httpService.get.mockReturnValue(
        of(axiosRes({ success: 'False', message: 'No resource (for this client and company) with the specified parameter(s).' })),
      );

      await expect(service.getInterfaces(2)).resolves.toEqual([]);
    });

    it('lanza ServiceUnavailableException ante otro error de InfraDoc', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'False', message: 'Boom' })));

      await expect(service.getInterfaces(2)).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('getNetworks', () => {
    const rawNet = (override: Record<string, unknown> = {}) => ({
      network_id: '1',
      network_name: 'LAN',
      network: '192.168.1.0/24',
      network_archived_at: null,
      ...override,
    });

    it('llama a networks/read.php con client_id y header X-API-Key', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'True', count: 1, data: [rawNet()] })));

      const result = await service.getNetworks(42);

      expect(result).toHaveLength(1);
      expect(httpService.get).toHaveBeenCalledWith(
        'http://infradoc.test/api/v1/networks/read.php',
        expect.objectContaining({
          headers: { 'X-API-Key': 'test-api-key' },
          params: expect.objectContaining({ client_id: 42 }),
        }),
      );
    });

    it('excluye redes archivadas', async () => {
      httpService.get.mockReturnValue(
        of(axiosRes({ success: 'True', data: [rawNet(), rawNet({ network_id: '2', network_archived_at: '2026-01-01' })] })),
      );

      const result = await service.getNetworks(42);

      expect(result.map((n) => n.network_id)).toEqual(['1']);
    });

    it('devuelve array vacío cuando InfraDoc responde No resource', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'False', message: 'No resource (for this client)' })));

      await expect(service.getNetworks(42)).resolves.toEqual([]);
    });

    it('lanza ServiceUnavailableException ante otro error', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'False', message: 'Boom' })));

      await expect(service.getNetworks(42)).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('getLocations', () => {
    it('llama a locations/read.php con client_id', async () => {
      const locs = [{ location_id: '5', location_name: 'Central' }];
      httpService.get.mockReturnValue(of(axiosRes({ success: 'True', data: locs })));

      await expect(service.getLocations(42)).resolves.toEqual(locs);
      expect(httpService.get).toHaveBeenCalledWith(
        'http://infradoc.test/api/v1/locations/read.php',
        expect.objectContaining({
          headers: { 'X-API-Key': 'test-api-key' },
          params: expect.objectContaining({ client_id: 42 }),
        }),
      );
    });

    it('devuelve array vacío cuando InfraDoc responde No resource', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'False', message: 'No resource' })));

      await expect(service.getLocations(42)).resolves.toEqual([]);
    });

    it('lanza ServiceUnavailableException ante otro error', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'False', message: 'Boom' })));

      await expect(service.getLocations(42)).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
