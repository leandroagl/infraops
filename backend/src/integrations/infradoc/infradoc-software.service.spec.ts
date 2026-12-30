import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { tlsAgent } from '../../common/http/tls-agent';
import { ServiceUnavailableException } from '@nestjs/common';
import { AxiosHeaders, AxiosResponse } from 'axios';
import { of } from 'rxjs';
import { InfradocSoftwareService } from './infradoc-software.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

describe('InfradocSoftwareService', () => {
  let service: InfradocSoftwareService;
  let httpService: { get: jest.Mock };
  let integrationConfigService: { getInfraDocConfigDecrypted: jest.Mock };

  const makeRawSoftware = (override: Record<string, unknown> = {}) => ({
    software_id: '7',
    software_name: 'Kaspersky Endpoint Security Cloud',
    software_version: 'Plus',
    software_type: 'Security Software',
    software_license_type: 'Device',
    software_key: 'AAAA-BBBB-CCCC-DDDD',
    software_seats: '25',
    software_expire: '2027-03-15',
    software_client_id: '42',
    software_archived_at: null,
    ...override,
  });

  const axiosRes = (data: object): AxiosResponse => ({
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

  const mockSoftware = (rows: object[]) =>
    httpService.get.mockReturnValue(of(axiosRes({ success: 'True', count: rows.length, data: rows })));

  beforeEach(async () => {
    httpService = { get: jest.fn() };
    integrationConfigService = {
      getInfraDocConfigDecrypted: jest.fn().mockResolvedValue({ url: 'http://infradoc.test', apiKey: 'test-api-key' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InfradocSoftwareService,
        { provide: HttpService, useValue: httpService },
        { provide: IntegrationConfigService, useValue: integrationConfigService },
      ],
    }).compile();

    service = module.get<InfradocSoftwareService>(InfradocSoftwareService);
  });

  it('usa el agente TLS según la config de InfraDoc', async () => {
    integrationConfigService.getInfraDocConfigDecrypted.mockResolvedValue({ url: 'https://doc', apiKey: 'k', rejectUnauthorized: true });
    mockSoftware([]);

    await service.getSecurityLicenses(42);

    expect(httpService.get.mock.calls[0][1].httpsAgent).toBe(tlsAgent(true));
  });

  describe('getSecurityLicenses', () => {
    it('llama a software/read.php filtrando por client_id', async () => {
      mockSoftware([]);

      await service.getSecurityLicenses(42);

      expect(httpService.get).toHaveBeenCalledWith(
        'http://infradoc.test/api/v1/software/read.php',
        expect.objectContaining({
          headers: expect.objectContaining({ 'X-API-Key': 'test-api-key' }),
          params: expect.objectContaining({ client_id: 42 }),
        }),
      );
      const [, opts] = httpService.get.mock.calls[0];
      expect(opts.params?.api_key).toBeUndefined();
    });

    it('mapea la licencia de seguridad a un DTO propio', async () => {
      mockSoftware([makeRawSoftware()]);

      const result = await service.getSecurityLicenses(42);

      expect(result).toEqual([
        {
          infradocSoftwareId: 7,
          productName: 'Kaspersky Endpoint Security Cloud',
          version: 'Plus',
          licenseType: 'Device',
          seats: 25,
          expiresAt: '2027-03-15',
        },
      ]);
    });

    it('nunca expone software_key', async () => {
      mockSoftware([makeRawSoftware()]);

      const result = await service.getSecurityLicenses(42);

      expect(JSON.stringify(result)).not.toContain('AAAA-BBBB-CCCC-DDDD');
    });

    it('descarta el software que no es Security Software', async () => {
      mockSoftware([
        makeRawSoftware({ software_id: '1', software_type: 'SaaS' }),
        makeRawSoftware({ software_id: '2', software_type: 'Other' }),
        makeRawSoftware({ software_id: '3' }),
      ]);

      const result = await service.getSecurityLicenses(42);

      expect(result.map(l => l.infradocSoftwareId)).toEqual([3]);
    });

    it('reconoce el tipo sin importar mayúsculas ni espacios', async () => {
      mockSoftware([makeRawSoftware({ software_type: '  security software ' })]);

      const result = await service.getSecurityLicenses(42);

      expect(result).toHaveLength(1);
    });

    it('descarta licencias archivadas', async () => {
      mockSoftware([makeRawSoftware({ software_archived_at: '2026-01-01 10:00:00' })]);

      const result = await service.getSecurityLicenses(42);

      expect(result).toEqual([]);
    });

    it('descarta licencias de otro cliente aunque la API las devuelva', async () => {
      mockSoftware([makeRawSoftware({ software_client_id: '99' })]);

      const result = await service.getSecurityLicenses(42);

      expect(result).toEqual([]);
    });

    it('seats vacío o no numérico → null; "0" → 0', async () => {
      mockSoftware([
        makeRawSoftware({ software_id: '1', software_seats: '' }),
        makeRawSoftware({ software_id: '2', software_seats: null }),
        makeRawSoftware({ software_id: '3', software_seats: 'abc' }),
        makeRawSoftware({ software_id: '4', software_seats: '0' }),
      ]);

      const result = await service.getSecurityLicenses(42);

      expect(result.map(l => l.seats)).toEqual([null, null, null, 0]);
    });

    it('campos de texto vacíos → null', async () => {
      mockSoftware([
        makeRawSoftware({ software_version: '', software_license_type: '', software_expire: '' }),
      ]);

      const [license] = await service.getSecurityLicenses(42);

      expect(license.version).toBeNull();
      expect(license.licenseType).toBeNull();
      expect(license.expiresAt).toBeNull();
    });

    it('devuelve [] cuando InfraDoc responde "No resource"', async () => {
      httpService.get.mockReturnValue(
        of(axiosRes({ success: 'False', message: 'No resource (for this client and company) with the specified parameter(s).' })),
      );

      await expect(service.getSecurityLicenses(42)).resolves.toEqual([]);
    });

    it('lanza ServiceUnavailableException ante otro error de InfraDoc', async () => {
      httpService.get.mockReturnValue(of(axiosRes({ success: 'False', message: 'Auth failed' })));

      await expect(service.getSecurityLicenses(42)).rejects.toThrow(ServiceUnavailableException);
    });

    it('lanza error si InfraDoc no está configurado', async () => {
      integrationConfigService.getInfraDocConfigDecrypted.mockResolvedValue({ url: null, apiKey: null });

      await expect(service.getSecurityLicenses(42)).rejects.toThrow('URL y API key de InfraDoc no configuradas');
    });
  });
});
