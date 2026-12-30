import { Test, TestingModule } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { tlsAgent } from '../common/http/tls-agent';
import { AxiosHeaders, AxiosResponse } from 'axios';
import { of, throwError } from 'rxjs';
import { NotificationsService } from './notifications.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let httpService: { get: jest.Mock };
  let integrationConfig: { getInfraDocConfigDecrypted: jest.Mock };

  const axiosRes = (data: object): AxiosResponse => ({
    data, status: 200, statusText: 'OK', headers: {},
    config: { headers: new AxiosHeaders() },
  });

  const CLIENTS_OK = {
    success: 'True',
    data: [{ client_id: '1', client_name: 'Acme SA' }],
  };

  const setupMock = (
    assetsData: object[] = [],
    certsData: object[] = [],
    domainsData: object[] = [],
    softwareData: object[] = [],
    servicesData: object[] = [],
  ) => {
    httpService.get.mockImplementation((url: string) => {
      if (url.includes('/clients/'))      return of(axiosRes(CLIENTS_OK));
      if (url.includes('/assets/'))       return of(axiosRes({ success: 'True', data: assetsData }));
      if (url.includes('/certificates/')) return of(axiosRes({ success: 'True', data: certsData }));
      if (url.includes('/domains/'))      return of(axiosRes({ success: 'True', data: domainsData }));
      if (url.includes('/software/'))     return of(axiosRes({ success: 'True', data: softwareData }));
      if (url.includes('/services/'))     return of(axiosRes({ success: 'True', data: servicesData }));
      return of(axiosRes({ success: 'True', data: [] }));
    });
  };

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-28'));
    httpService = { get: jest.fn() };
    integrationConfig = {
      getInfraDocConfigDecrypted: jest.fn().mockResolvedValue({ url: 'http://infradoc.test', apiKey: 'test-key' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: HttpService, useValue: httpService },
        { provide: IntegrationConfigService, useValue: integrationConfig },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('usa el agente TLS según la config de InfraDoc', async () => {
    integrationConfig.getInfraDocConfigDecrypted.mockResolvedValue({ url: 'https://doc', apiKey: 'k', rejectUnauthorized: true });
    setupMock();

    await service.getExpirations();

    expect(httpService.get.mock.calls.length).toBeGreaterThan(0);
    for (const [, opts] of httpService.get.mock.calls) expect(opts.httpsAgent).toBe(tlsAgent(true));
  });

  it('usa la URL y la API key de la configuración de integraciones (no del env)', async () => {
    integrationConfig.getInfraDocConfigDecrypted.mockResolvedValue({ url: 'http://desde-ui.test', apiKey: 'key-ui' });
    setupMock();

    await service.getExpirations();

    const [url, opts] = httpService.get.mock.calls[0];
    expect(url).toBe('http://desde-ui.test/api/v1/clients/read.php');
    expect(opts.headers['X-API-Key']).toBe('key-ui');
    expect(opts.params?.api_key).toBeUndefined();
  });

  it('falla con mensaje claro si InfraDoc no está configurado en Integraciones', async () => {
    integrationConfig.getInfraDocConfigDecrypted.mockResolvedValue({ url: '', apiKey: '' });

    await expect(service.getExpirations()).rejects.toThrow('URL y API key de InfraDoc no configuradas');
  });

  it('normaliza un asset con warranty_expire a ExpirationItemDto', async () => {
    setupMock([{
      asset_id: '101', asset_name: 'Server Dell R640',
      asset_warranty_expire: '2026-07-05', asset_client_id: '1',
    }]);

    const result = await service.getExpirations(90);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      sourceId: '101',
      type: 'asset_warranty',
      clientId: 1,
      clientName: 'Acme SA',
      itemName: 'Server Dell R640',
      expireDate: '2026-07-05',
      daysUntil: 7,
    });
  });

  it('sourceId se normaliza a string aunque InfraDoc lo mande numérico', async () => {
    setupMock([{
      asset_id: 101, asset_name: 'Server Dell R640',
      asset_warranty_expire: '2026-07-05', asset_client_id: '1',
    }]);

    const result = await service.getExpirations(90);
    expect(result[0].sourceId).toBe('101');
  });

  it('descarta items sin id de origen', async () => {
    setupMock([{
      asset_id: null, asset_name: 'Sin id',
      asset_warranty_expire: '2026-07-05', asset_client_id: '1',
    }]);

    const result = await service.getExpirations(90);
    expect(result).toHaveLength(0);
  });

  it('omite assets sin asset_warranty_expire', async () => {
    setupMock([{ asset_id: '1', asset_name: 'Sin garantía', asset_warranty_expire: null, asset_client_id: '1' }]);

    const result = await service.getExpirations(90);
    expect(result).toHaveLength(0);
  });

  it('incluye expirados y dentro del horizonte, excluye más allá', async () => {
    setupMock([
      { asset_id: '1', asset_name: 'Expirado', asset_warranty_expire: '2026-06-27', asset_client_id: '1' },
      { asset_id: '2', asset_name: 'En 90d',   asset_warranty_expire: '2026-09-26', asset_client_id: '1' },
      { asset_id: '3', asset_name: 'En 91d',   asset_warranty_expire: '2026-09-27', asset_client_id: '1' },
    ]);

    const result = await service.getExpirations(90);
    expect(result).toHaveLength(2);
    expect(result.map(i => i.itemName)).toContain('Expirado');
    expect(result.map(i => i.itemName)).toContain('En 90d');
  });

  it('sin days devuelve todos los items incluyendo futuros lejanos', async () => {
    setupMock([
      { asset_id: '1', asset_name: 'Lejano',   asset_warranty_expire: '2027-01-01', asset_client_id: '1' },
      { asset_id: '2', asset_name: 'Expirado', asset_warranty_expire: '2026-05-01', asset_client_id: '1' },
    ]);

    const result = await service.getExpirations(undefined);
    expect(result).toHaveLength(2);
  });

  it('ordena por expireDate ASC — expirados primero', async () => {
    setupMock([
      { asset_id: '1', asset_name: 'Futuro',   asset_warranty_expire: '2026-07-10', asset_client_id: '1' },
      { asset_id: '2', asset_name: 'Expirado', asset_warranty_expire: '2026-06-20', asset_client_id: '1' },
    ]);

    const result = await service.getExpirations(90);
    expect(result[0].itemName).toBe('Expirado');
    expect(result[1].itemName).toBe('Futuro');
  });

  it('usa fallback clientName cuando el client_id no está en el mapa', async () => {
    setupMock([{
      asset_id: '1', asset_name: 'Servidor', asset_warranty_expire: '2026-07-01', asset_client_id: '99',
    }]);

    const result = await service.getExpirations(90);
    expect(result[0].clientName).toBe('Cliente 99');
  });

  it('normaliza un software con software_expire y software_client_id', async () => {
    setupMock([], [], [], [{
      software_id: '1', software_name: 'Kaspersky',
      software_expire: '2026-07-15', software_client_id: '1',
    }]);

    const result = await service.getExpirations(90);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      sourceId: '1',
      type: 'software',
      clientId: 1,
      clientName: 'Acme SA',
      itemName: 'Kaspersky',
      expireDate: '2026-07-15',
      daysUntil: 17,
    });
  });

  it('normaliza un service con service_review_due', async () => {
    setupMock([], [], [], [], [{
      service_id: '7', service_name: 'Backup NAS',
      service_review_due: '2026-07-10', service_client_id: '1',
    }]);

    const result = await service.getExpirations(90);
    expect(result).toEqual([{
      sourceId: '7',
      type: 'service_review',
      clientId: 1,
      clientName: 'Acme SA',
      itemName: 'Backup NAS',
      expireDate: '2026-07-10',
      daysUntil: 12,
    }]);
  });

  it('omite services sin service_review_due', async () => {
    setupMock([], [], [], [], [{
      service_id: '7', service_name: 'Sin fecha', service_review_due: null, service_client_id: '1',
    }]);
    expect(await service.getExpirations(90)).toEqual([]);
  });

  it('excluye un service archivado', async () => {
    setupMock([], [], [], [], [
      { service_id: '1', service_name: 'Activo',    service_review_due: '2026-07-05', service_client_id: '1', service_archived_at: null },
      { service_id: '2', service_name: 'Archivado', service_review_due: '2026-07-05', service_client_id: '1', service_archived_at: '2026-06-01 10:00:00' },
    ]);
    const result = await service.getExpirations(90);
    expect(result.map(r => r.itemName)).toEqual(['Activo']);
  });

  it('services con "No resource" no rompe los demás tipos', async () => {
    httpService.get.mockImplementation((url: string) => {
      if (url.includes('/clients/'))  return of(axiosRes(CLIENTS_OK));
      if (url.includes('/services/')) return of(axiosRes({ success: 'False', message: 'No resource (for this client and company) with the specified parameter(s).' }));
      if (url.includes('/software/')) return of(axiosRes({ success: 'True', data: [{
        software_id: '1', software_name: 'Kaspersky', software_expire: '2026-07-15', software_client_id: '1',
      }] }));
      return of(axiosRes({ success: 'True', data: [] }));
    });
    const result = await service.getExpirations(90);
    expect(result.map(r => r.type)).toEqual(['software']);
  });

  it('un error de /services (ej. 403) no tira abajo los demás tipos', async () => {
    httpService.get.mockImplementation((url: string) => {
      if (url.includes('/clients/'))  return of(axiosRes(CLIENTS_OK));
      if (url.includes('/services/')) return throwError(() => new Error('Request failed with status code 403'));
      if (url.includes('/software/')) return of(axiosRes({ success: 'True', data: [{
        software_id: '1', software_name: 'Kaspersky', software_expire: '2026-07-15', software_client_id: '1',
      }] }));
      return of(axiosRes({ success: 'True', data: [] }));
    });
    const result = await service.getExpirations(90);
    expect(result.map(r => r.type)).toEqual(['software']);
  });

  it('services con success False (no "No resource") se ignora sin romper los demás', async () => {
    httpService.get.mockImplementation((url: string) => {
      if (url.includes('/clients/'))  return of(axiosRes(CLIENTS_OK));
      if (url.includes('/services/')) return of(axiosRes({ success: 'False', message: 'Permission denied' }));
      if (url.includes('/software/')) return of(axiosRes({ success: 'True', data: [{
        software_id: '1', software_name: 'Kaspersky', software_expire: '2026-07-15', software_client_id: '1',
      }] }));
      return of(axiosRes({ success: 'True', data: [] }));
    });
    const result = await service.getExpirations(90);
    expect(result.map(r => r.type)).toEqual(['software']);
  });

  it('normaliza un dominio con domain_expire', async () => {
    setupMock([], [], [{
      domain_id: '1', domain_name: 'acme.com.ar',
      domain_expire: '2026-07-05', domain_client_id: '1',
    }]);

    const result = await service.getExpirations(90);
    expect(result[0].type).toBe('domain');
    expect(result[0].itemName).toBe('acme.com.ar');
    expect(result[0].sourceId).toBe('1');
  });

  it('lanza ServiceUnavailableException si InfraDoc responde success False (ej: key inválida)', async () => {
    httpService.get.mockImplementation((url: string) => {
      if (url.includes('/clients/'))
        return of(axiosRes({ success: 'False', message: 'Authentication failed. API key is invalid or has expired.' }));
      return of(axiosRes({ success: 'True', data: [] }));
    });

    await expect(service.getExpirations(90)).rejects.toThrow(ServiceUnavailableException);
    await expect(service.getExpirations(90)).rejects.toThrow(/Authentication failed/);
  });

  it('trata "No resource" como lista vacía (tipo sin ítems), no como error', async () => {
    httpService.get.mockImplementation((url: string) => {
      if (url.includes('/clients/'))      return of(axiosRes(CLIENTS_OK));
      if (url.includes('/assets/'))       return of(axiosRes({ success: 'False', message: 'No resource (for this client and company) with the specified parameter(s).' }));
      if (url.includes('/certificates/')) return of(axiosRes({ success: 'True', data: [{
        certificate_id: '1', certificate_name: 'cert.pem',
        certificate_expire: '2026-07-05', certificate_client_id: '1',
      }] }));
      return of(axiosRes({ success: 'True', data: [] }));
    });

    const result = await service.getExpirations(90);
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('certificate');
  });

  it('omite items cuyo client_id es null — no genera "Cliente NaN"', async () => {
    setupMock([], [], [{
      domain_id: '1', domain_name: 'sincliente.com',
      domain_expire: '2026-07-05', domain_client_id: null,
    }]);

    const result = await service.getExpirations(90);
    expect(result).toHaveLength(0);
  });

  it('excluye un asset archivado (asset_archived_at no nulo)', async () => {
    setupMock([
      { asset_id: '1', asset_name: 'Activo',    asset_warranty_expire: '2026-07-05', asset_client_id: '1', asset_archived_at: null },
      { asset_id: '2', asset_name: 'Archivado', asset_warranty_expire: '2026-07-05', asset_client_id: '1', asset_archived_at: '2026-06-01 10:00:00' },
    ]);

    const result = await service.getExpirations(90);

    expect(result).toHaveLength(1);
    expect(result[0].itemName).toBe('Activo');
  });

  it('excluye un certificado archivado', async () => {
    setupMock([], [
      { certificate_id: '1', certificate_name: 'activo.pem',    certificate_expire: '2026-07-05', certificate_client_id: '1', certificate_archived_at: null },
      { certificate_id: '2', certificate_name: 'archivado.pem', certificate_expire: '2026-07-05', certificate_client_id: '1', certificate_archived_at: '2026-06-01 10:00:00' },
    ]);

    const result = await service.getExpirations(90);

    expect(result).toHaveLength(1);
    expect(result[0].itemName).toBe('activo.pem');
  });

  it('excluye un dominio archivado', async () => {
    setupMock([], [], [
      { domain_id: '1', domain_name: 'activo.com',    domain_expire: '2026-07-05', domain_client_id: '1', domain_archived_at: null },
      { domain_id: '2', domain_name: 'archivado.com', domain_expire: '2026-07-05', domain_client_id: '1', domain_archived_at: '2026-06-01 10:00:00' },
    ]);

    const result = await service.getExpirations(90);

    expect(result).toHaveLength(1);
    expect(result[0].itemName).toBe('activo.com');
  });

  it('excluye un software archivado', async () => {
    setupMock([], [], [], [
      { software_id: '1', software_name: 'Activo',    software_expire: '2026-07-05', software_client_id: '1', software_archived_at: null },
      { software_id: '2', software_name: 'Archivado', software_expire: '2026-07-05', software_client_id: '1', software_archived_at: '2026-06-01 10:00:00' },
    ]);

    const result = await service.getExpirations(90);

    expect(result).toHaveLength(1);
    expect(result[0].itemName).toBe('Activo');
  });

  it('no llama a InfraDoc cuando la configuración está vacía', async () => {
    integrationConfig.getInfraDocConfigDecrypted.mockResolvedValue({ url: '', apiKey: '' });
    await expect(service.getExpirations(90)).rejects.toThrow('URL y API key de InfraDoc no configuradas');
    expect(httpService.get).not.toHaveBeenCalled();
  });
});
