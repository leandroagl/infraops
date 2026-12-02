import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ClientsService } from '../../clients/clients.service';
import {
  InfradocAssetsService,
  RawInfradocAsset,
} from './infradoc-assets.service';
import { InfrastructureService } from './infrastructure.service';
import { InfradocSoftwareService, SecurityLicense } from './infradoc-software.service';
import { TaskConfigService } from '../../task-config/task-config.service';
import { TaskType } from '../../tasks/task-type.enum';

describe('InfrastructureService', () => {
  let service: InfrastructureService;
  let clientsService: {
    findInfradocId: jest.Mock;
    findClientMeta: jest.Mock;
  };
  let infradocAssetsService: {
    getAssets: jest.Mock;
    getAssetInterfaces: jest.Mock;
  };
  let taskConfigService: { findOne: jest.Mock };
  let infradocSoftwareService: { getSecurityLicenses: jest.Mock };

  const makeAsset = (
    override: Partial<RawInfradocAsset> = {},
  ): RawInfradocAsset => ({
    asset_id: '1',
    asset_name: 'host1.kemini',
    asset_type: 'Server',
    asset_make: 'HPE',
    asset_description: null,
    interface_ip: '192.168.0.104',
    interface_name: null,
    asset_os: 'VMware ESXi 7.0.0',
    asset_model: 'ProLiant DL380 Gen10',
    asset_uri: null,
    asset_uri_2: null,
    ...override,
  });

  const mockRawServer = (name: string, id = '1') => ({
    asset_id: id,
    asset_name: name,
    asset_type: 'server',
    asset_make: 'Dell',
    asset_model: 'R740',
    asset_os: 'VMware ESXi',
    asset_description: null,
    interface_ip: '10.0.0.1',
    interface_name: null,
    asset_uri: null,
    asset_uri_2: null,
  });

  beforeEach(async () => {
    clientsService = {
      findInfradocId: jest.fn().mockResolvedValue(42),
      findClientMeta: jest
        .fn()
        .mockResolvedValue({ isInternal: false, infradocId: 42 }),
    };
    infradocAssetsService = {
      getAssets: jest.fn().mockResolvedValue([]),
      getAssetInterfaces: jest.fn().mockResolvedValue([]),
    };
    taskConfigService = {
      findOne: jest
        .fn()
        .mockResolvedValue({ ondraOwnedHosts: [] }),
    };
    infradocSoftwareService = { getSecurityLicenses: jest.fn().mockResolvedValue([]) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InfrastructureService,
        { provide: ClientsService, useValue: clientsService },
        { provide: InfradocAssetsService, useValue: infradocAssetsService },
        { provide: TaskConfigService, useValue: taskConfigService },
        { provide: InfradocSoftwareService, useValue: infradocSoftwareService },
      ],
    }).compile();

    service = module.get<InfrastructureService>(InfrastructureService);
  });

  describe('getSecurityLicenses', () => {
    const license: SecurityLicense = {
      infradocSoftwareId: 7,
      productName: 'Kaspersky Endpoint Security Cloud',
      version: null,
      licenseType: 'Device',
      seats: 25,
      expiresAt: '2027-03-15',
    };

    it('devuelve las licencias de seguridad del cliente leídas de InfraDoc', async () => {
      infradocSoftwareService.getSecurityLicenses.mockResolvedValue([license]);

      const result = await service.getSecurityLicenses('client-uuid');

      expect(clientsService.findClientMeta).toHaveBeenCalledWith('client-uuid');
      expect(infradocSoftwareService.getSecurityLicenses).toHaveBeenCalledWith(42);
      expect(result).toEqual([license]);
    });

    it('lanza NotFoundException si el cliente no existe en InfraOps', async () => {
      clientsService.findClientMeta.mockResolvedValue(null);

      await expect(service.getSecurityLicenses('uuid-no-existe')).rejects.toThrow(NotFoundException);
      expect(infradocSoftwareService.getSecurityLicenses).not.toHaveBeenCalled();
    });

    it('devuelve [] sin consultar InfraDoc si el cliente no está vinculado a InfraDoc', async () => {
      clientsService.findClientMeta.mockResolvedValue({ isInternal: true, infradocId: null });

      await expect(service.getSecurityLicenses('client-uuid')).resolves.toEqual([]);
      expect(infradocSoftwareService.getSecurityLicenses).not.toHaveBeenCalled();
    });
  });

  describe('getUpsAssets', () => {
    const makeUps = (override: Partial<RawInfradocAsset> = {}): RawInfradocAsset =>
      makeAsset({
        asset_id: '20',
        asset_name: 'UPS Rack Principal',
        asset_type: 'UPS',
        asset_make: 'APC',
        asset_os: null,
        asset_model: 'SMT1500',
        ...override,
      });

    it('devuelve una entrada por asset tipo ups, deduplicando filas por interfaz', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeUps({ asset_id: '20', interface_ip: '10.0.0.5' }),
        makeUps({ asset_id: '20', interface_ip: '10.0.0.6' }),
      ]);

      const result = await service.getUpsAssets('uuid-1');

      expect(result).toHaveLength(1);
      expect(result[0].assetId).toBe(20);
      expect(result[0].name).toBe('UPS Rack Principal');
    });

    it('lee battery_installed/watts/va desde asset_specs', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeUps({
          asset_specs: { battery_installed: '2025-06-01', watts: 900, va: 1500 },
        }),
      ]);

      const result = await service.getUpsAssets('uuid-1');

      expect(result[0].batteryInstalled).toBe('2025-06-01');
      expect(result[0].watts).toBe(900);
      expect(result[0].va).toBe(1500);
    });

    it('deja batteryInstalled/watts/va en null cuando no hay asset_specs', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([makeUps({ asset_specs: null })]);

      const result = await service.getUpsAssets('uuid-1');

      expect(result[0].batteryInstalled).toBeNull();
      expect(result[0].watts).toBeNull();
      expect(result[0].va).toBeNull();
    });

    it('ignora assets que no son tipo ups', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeUps({ asset_id: '20' }),
        makeAsset({ asset_id: '21', asset_type: 'Server' }),
      ]);

      const result = await service.getUpsAssets('uuid-1');

      expect(result).toHaveLength(1);
      expect(result[0].assetId).toBe(20);
    });

    it('devuelve [] si el cliente no tiene infradocId', async () => {
      clientsService.findClientMeta.mockResolvedValue({ isInternal: true, infradocId: null });

      await expect(service.getUpsAssets('uuid-1')).resolves.toEqual([]);
      expect(infradocAssetsService.getAssets).not.toHaveBeenCalled();
    });
  });

  it('lanza NotFoundException si el cliente no existe en InfraOps', async () => {
    clientsService.findClientMeta.mockResolvedValue(null);

    await expect(
      service.getClientInfrastructure('uuid-no-existe'),
    ).rejects.toThrow(NotFoundException);
  });

  it('pasa el infradocId correcto a getAssets', async () => {
    clientsService.findClientMeta.mockResolvedValue({
      isInternal: false,
      infradocId: 99,
    });
    infradocAssetsService.getAssets.mockResolvedValue([]);

    await service.getClientInfrastructure('uuid-1');

    expect(infradocAssetsService.getAssets).toHaveBeenCalledWith(99);
  });

  it('agrupa hosts ESXi (asset_type=Server) en esxiHosts', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([
      makeAsset({
        asset_id: '2',
        asset_name: 'host1.kemini',
        asset_type: 'Server',
        asset_os: 'VMware ESXi 7.0.0',
      }),
    ]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.esxiHosts).toHaveLength(1);
    expect(result.esxiHosts[0]).toEqual({
      assetId: 2,
      name: 'host1.kemini',
      ip: '192.168.0.104',
      bmcIp: null,
      bmcType: null,
      os: 'VMware ESXi 7.0.0',
      make: 'HPE',
      model: 'ProLiant DL380 Gen10',
      uri1: null,
      uri2: null,
    });
    expect(result.windowsVMs).toHaveLength(0);
    expect(result.nas).toHaveLength(0);
    expect(result.routers).toHaveLength(0);
  });

  it('agrupa Virtual Machine con Windows Server SIN description DC en windowsVMs', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([
      makeAsset({
        asset_id: '3',
        asset_name: 'SRV-FILE',
        asset_type: 'Virtual Machine',
        asset_os: 'Windows Server 2019',
        asset_make: null,
        asset_description: null,
      }),
      makeAsset({
        asset_id: '4',
        asset_name: 'SRV-APP',
        asset_type: 'Virtual Machine',
        asset_os: 'Windows Server 2022',
        asset_make: null,
        asset_description: '',
      }),
    ]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.windowsVMs).toHaveLength(2);
    expect(result.windowsVMs[0].name).toBe('SRV-FILE');
    expect(result.windowsVMs[1].name).toBe('SRV-APP');
    expect(result.domainControllers).toHaveLength(0);
  });

  it('ignora Virtual Machine con Windows 10 (no es Windows Server)', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([
      makeAsset({
        asset_id: '5',
        asset_name: 'SOPORTE NEO',
        asset_type: 'Virtual Machine',
        asset_os: 'Windows 10 Pro',
        asset_make: null,
      }),
    ]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.windowsVMs).toHaveLength(0);
    expect(result.esxiHosts).toHaveLength(0);
  });

  it('agrupa QNAP (asset_type=Other, asset_make=QNAP) en nas', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([
      makeAsset({
        asset_id: '10',
        asset_name: 'QNAP',
        asset_type: 'Other',
        asset_make: 'QNAP',
        asset_os: null,
      }),
    ]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.nas).toHaveLength(1);
    expect(result.nas[0].name).toBe('QNAP');
    expect(result.windowsVMs).toHaveLength(0);
  });

  // InfraDoc 26.12: los NAS ahora se registran con su propio asset_type=NAS.
  // La detección debe agruparlos por tipo, no por marca (ya no dependen de make=QNAP).
  it('agrupa asset_type=NAS en nas aunque la marca no sea QNAP', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([
      makeAsset({
        asset_id: '11',
        asset_name: 'NAS-BACKUP',
        asset_type: 'NAS',
        asset_make: 'Synology',
        asset_os: null,
      }),
    ]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.nas).toHaveLength(1);
    expect(result.nas[0].name).toBe('NAS-BACKUP');
    expect(result.esxiHosts).toHaveLength(0);
  });

  it('agrupa Firewall/Router en routers', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([
      makeAsset({
        asset_id: '1',
        asset_name: 'MikroTik MASTER',
        asset_type: 'Firewall/Router',
        asset_os: null,
      }),
      makeAsset({
        asset_id: '2',
        asset_name: 'MikroTik BACKUP',
        asset_type: 'Firewall/Router',
        asset_os: null,
      }),
    ]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.routers).toHaveLength(2);
    expect(result.routers[0].name).toBe('MikroTik MASTER');
    expect(result.routers[1].name).toBe('MikroTik BACKUP');
  });

  it('devuelve arrays vacíos para categorías sin assets', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.esxiHosts).toEqual([]);
    expect(result.windowsVMs).toEqual([]);
    expect(result.nas).toEqual([]);
    expect(result.routers).toEqual([]);
  });

  it('ignora assets de tipo desconocido sin lanzar error', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([
      makeAsset({ asset_type: 'Access Point' }),
      makeAsset({ asset_type: 'Printer' }),
    ]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.esxiHosts).toHaveLength(0);
    expect(result.windowsVMs).toHaveLength(0);
    expect(result.nas).toHaveLength(0);
    expect(result.routers).toHaveLength(0);
  });

  it('mapea ip, os y model como null cuando InfraDoc devuelve null', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([
      makeAsset({ interface_ip: null, asset_os: null, asset_model: null }),
    ]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.esxiHosts[0].ip).toBeNull();
    expect(result.esxiHosts[0].bmcIp).toBeNull();
    expect(result.esxiHosts[0].bmcType).toBeNull();
    expect(result.esxiHosts[0].os).toBeNull();
    expect(result.esxiHosts[0].model).toBeNull();
  });

  it('normaliza ip, os y model a null cuando InfraDoc devuelve string vacío', async () => {
    infradocAssetsService.getAssets.mockResolvedValue([
      makeAsset({ interface_ip: '', asset_os: '', asset_model: '' }),
    ]);

    const result = await service.getClientInfrastructure('uuid-1');

    expect(result.esxiHosts[0].ip).toBeNull();
    expect(result.esxiHosts[0].bmcIp).toBeNull();
    expect(result.esxiHosts[0].bmcType).toBeNull();
    expect(result.esxiHosts[0].os).toBeNull();
    expect(result.esxiHosts[0].model).toBeNull();
  });

  it('propaga asset_uri y asset_uri_2 al mapear un server asset', async () => {
    const rawServer = {
      asset_id: '10', asset_name: 'ESXi-01', asset_type: 'server',
      asset_make: null, asset_os: null, asset_model: null,
      asset_description: null, interface_ip: '192.168.1.10',
      interface_name: null,
      asset_uri: 'https://esxi.cliente.com:344', asset_uri_2: 'https://esxi2.cliente.com:345',
    };

    infradocAssetsService.getAssets.mockResolvedValue([rawServer]);
    infradocAssetsService.getAssetInterfaces.mockResolvedValue([rawServer]);
    clientsService.findClientMeta.mockResolvedValue({
      isInternal: false,
      infradocId: 42,
    });

    const result = await service.getClientInfrastructure('uuid-client');
    expect(result.esxiHosts[0].uri1).toBe('https://esxi.cliente.com:344');
    expect(result.esxiHosts[0].uri2).toBe('https://esxi2.cliente.com:345');
  });

  describe('BMC resolution', () => {
    it('llama a getAssetInterfaces para cada servidor físico', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '2', asset_type: 'Server' }),
        makeAsset({ asset_id: '3', asset_type: 'Server' }),
      ]);

      await service.getClientInfrastructure('uuid-1');

      expect(infradocAssetsService.getAssetInterfaces).toHaveBeenCalledTimes(2);
      expect(infradocAssetsService.getAssetInterfaces).toHaveBeenCalledWith(2);
      expect(infradocAssetsService.getAssetInterfaces).toHaveBeenCalledWith(3);
    });

    it('NO llama a getAssetInterfaces para Virtual Machines ni NAS ni Routers', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({
          asset_id: '3',
          asset_type: 'Virtual Machine',
          asset_os: 'Windows Server 2019',
          asset_make: null,
        }),
        makeAsset({
          asset_id: '10',
          asset_type: 'Other',
          asset_make: 'QNAP',
          asset_os: null,
        }),
        makeAsset({
          asset_id: '1',
          asset_type: 'Firewall/Router',
          asset_os: null,
        }),
      ]);

      await service.getClientInfrastructure('uuid-1');

      expect(infradocAssetsService.getAssetInterfaces).not.toHaveBeenCalled();
    });

    it('popula bmcIp y bmcType cuando existe interfaz iLO', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '2', asset_type: 'Server' }),
      ]);
      infradocAssetsService.getAssetInterfaces.mockResolvedValue([
        makeAsset({ interface_name: 'VMware', interface_ip: '192.168.0.104' }),
        makeAsset({ interface_name: 'iLO', interface_ip: '192.168.0.200' }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.esxiHosts[0].bmcIp).toBe('192.168.0.200');
      expect(result.esxiHosts[0].bmcType).toBe('iLO');
    });

    it('popula bmcIp y bmcType cuando existe interfaz iDRAC', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '5', asset_type: 'Server' }),
      ]);
      infradocAssetsService.getAssetInterfaces.mockResolvedValue([
        makeAsset({ interface_name: 'iDRAC', interface_ip: '10.0.0.50' }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.esxiHosts[0].bmcIp).toBe('10.0.0.50');
      expect(result.esxiHosts[0].bmcType).toBe('iDRAC');
    });

    it('popula bmcIp y bmcType cuando existe interfaz xClarity (case-insensitive)', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '6', asset_type: 'Server' }),
      ]);
      infradocAssetsService.getAssetInterfaces.mockResolvedValue([
        makeAsset({ interface_name: 'XClarity', interface_ip: '10.0.1.99' }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.esxiHosts[0].bmcIp).toBe('10.0.1.99');
      expect(result.esxiHosts[0].bmcType).toBe('XClarity');
    });

    it('devuelve bmcIp null y bmcType null cuando no hay interfaz BMC', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '7', asset_type: 'Server' }),
      ]);
      infradocAssetsService.getAssetInterfaces.mockResolvedValue([
        makeAsset({ interface_name: 'VMware', interface_ip: '192.168.0.104' }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.esxiHosts[0].bmcIp).toBeNull();
      expect(result.esxiHosts[0].bmcType).toBeNull();
    });

    it('devuelve bmcIp null cuando la interfaz BMC existe pero no tiene IP', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '8', asset_type: 'Server' }),
      ]);
      infradocAssetsService.getAssetInterfaces.mockResolvedValue([
        makeAsset({ interface_name: 'iLO', interface_ip: null }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.esxiHosts[0].bmcIp).toBeNull();
      expect(result.esxiHosts[0].bmcType).toBe('iLO'); // type preserved even without IP
    });

    it('popula bmcIp desde las filas de getAssets cuando getAssetInterfaces solo devuelve la interfaz primaria', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '2', asset_type: 'Server', interface_name: null,    interface_ip: '192.168.0.104' }),
        makeAsset({ asset_id: '2', asset_type: 'Server', interface_name: 'iDRAC', interface_ip: '10.0.0.50' }),
      ]);
      infradocAssetsService.getAssetInterfaces.mockResolvedValue([
        makeAsset({ interface_name: null, interface_ip: '192.168.0.104' }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.esxiHosts[0].bmcIp).toBe('10.0.0.50');
      expect(result.esxiHosts[0].bmcType).toBe('iDRAC');
    });

    it('devuelve bmcIp null cuando getAssetInterfaces falla (degradación graceful)', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '10', asset_type: 'Server' }),
      ]);
      infradocAssetsService.getAssetInterfaces.mockRejectedValue(
        new Error('InfraDoc timeout'),
      );

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.esxiHosts).toHaveLength(1);
      expect(result.esxiHosts[0].bmcIp).toBeNull();
      expect(result.esxiHosts[0].bmcType).toBeNull();
    });

    it('toma la primera interfaz BMC cuando hay múltiples coincidencias', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '9', asset_type: 'Server' }),
      ]);
      infradocAssetsService.getAssetInterfaces.mockResolvedValue([
        makeAsset({ interface_name: 'iLO', interface_ip: '10.0.0.1' }),
        makeAsset({ interface_name: 'iLO-2', interface_ip: '10.0.0.2' }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.esxiHosts[0].bmcIp).toBe('10.0.0.1');
    });
  });

  describe('domain controller detection', () => {
    it('mueve VM con description "Domain Controller" a domainControllers', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({
          asset_id: '5',
          asset_name: 'DC01',
          asset_type: 'Virtual Machine',
          asset_os: 'Windows Server 2022',
          asset_make: null,
          asset_description: 'Domain Controller',
        }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.domainControllers).toHaveLength(1);
      expect(result.domainControllers[0].name).toBe('DC01');
      expect(result.windowsVMs).toHaveLength(0);
    });

    it('detecta DC con description en minúsculas', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({
          asset_id: '6',
          asset_name: 'DC02',
          asset_type: 'Virtual Machine',
          asset_os: 'Windows Server 2019',
          asset_make: null,
          asset_description: 'domain controller - Primary',
        }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.domainControllers).toHaveLength(1);
      expect(result.domainControllers[0].name).toBe('DC02');
      expect(result.windowsVMs).toHaveLength(0);
    });

    it('separa correctamente DCs y VMs no-DC cuando ambos están presentes', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({
          asset_id: '3',
          asset_name: 'SRV-FILE',
          asset_type: 'Virtual Machine',
          asset_os: 'Windows Server 2019',
          asset_make: null,
          asset_description: null,
        }),
        makeAsset({
          asset_id: '5',
          asset_name: 'DC01',
          asset_type: 'Virtual Machine',
          asset_os: 'Windows Server 2022',
          asset_make: null,
          asset_description: 'Domain Controller',
        }),
      ]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.windowsVMs).toHaveLength(1);
      expect(result.windowsVMs[0].name).toBe('SRV-FILE');
      expect(result.domainControllers).toHaveLength(1);
      expect(result.domainControllers[0].name).toBe('DC01');
    });

    it('domainControllers es array vacío cuando no hay DCs', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([]);

      const result = await service.getClientInfrastructure('uuid-1');

      expect(result.domainControllers).toEqual([]);
    });
  });

  describe('linux VM detection', () => {
    it('agrupa Virtual Machine con OS Ubuntu en linuxVMs', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '10', asset_name: 'SRV-UBUNTU', asset_type: 'Virtual Machine', asset_os: 'Ubuntu 22.04', asset_make: null, asset_description: null }),
      ]);
      const result = await service.getClientInfrastructure('uuid-1');
      expect(result.linuxVMs).toHaveLength(1);
      expect(result.linuxVMs[0].name).toBe('SRV-UBUNTU');
      expect(result.windowsVMs).toHaveLength(0);
      expect(result.domainControllers).toHaveLength(0);
    });

    it('no incluye VMs Windows Server en linuxVMs', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '3', asset_name: 'SRV-FILE', asset_type: 'Virtual Machine', asset_os: 'Windows Server 2019', asset_make: null, asset_description: null }),
      ]);
      const result = await service.getClientInfrastructure('uuid-1');
      expect(result.linuxVMs).toHaveLength(0);
      expect(result.windowsVMs).toHaveLength(1);
    });

    it('no incluye VMs con asset_os null en linuxVMs', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '11', asset_name: 'VM-UNKNOWN', asset_type: 'Virtual Machine', asset_os: null, asset_make: null, asset_description: null }),
      ]);
      const result = await service.getClientInfrastructure('uuid-1');
      expect(result.linuxVMs).toHaveLength(0);
    });

    it('linuxVMs es array vacío cuando no hay VMs no-Windows', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([]);
      const result = await service.getClientInfrastructure('uuid-1');
      expect(result.linuxVMs).toEqual([]);
    });

    it('separa correctamente Windows, Linux y DCs cuando los tres están presentes', async () => {
      infradocAssetsService.getAssets.mockResolvedValue([
        makeAsset({ asset_id: '3', asset_name: 'SRV-FILE', asset_type: 'Virtual Machine', asset_os: 'Windows Server 2019', asset_make: null, asset_description: null }),
        makeAsset({ asset_id: '4', asset_name: 'DC01',     asset_type: 'Virtual Machine', asset_os: 'Windows Server 2022', asset_make: null, asset_description: 'Domain Controller' }),
        makeAsset({ asset_id: '10', asset_name: 'SRV-LINUX', asset_type: 'Virtual Machine', asset_os: 'Ubuntu 22.04', asset_make: null, asset_description: null }),
      ]);
      const result = await service.getClientInfrastructure('uuid-1');
      expect(result.windowsVMs).toHaveLength(1);
      expect(result.windowsVMs[0].name).toBe('SRV-FILE');
      expect(result.domainControllers).toHaveLength(1);
      expect(result.domainControllers[0].name).toBe('DC01');
      expect(result.linuxVMs).toHaveLength(1);
      expect(result.linuxVMs[0].name).toBe('SRV-LINUX');
    });
  });

  describe('ONDRA internal client', () => {
    it('filters ondra-owned hosts from regular client esxiHosts', async () => {
      clientsService.findClientMeta.mockResolvedValue({ isInternal: false, infradocId: 5 });
      taskConfigService.findOne.mockResolvedValue({
        ondraOwnedHosts: ['srv1-cloud.ondravirtual.com.ar'],
      } as any);
      infradocAssetsService.getAssets.mockResolvedValue([
        mockRawServer('srv1-cloud.ondravirtual.com.ar', '1'),
        mockRawServer('srv-client.cliente.com', '2'),
      ]);
      infradocAssetsService.getAssetInterfaces.mockResolvedValue([]);

      const result = await service.getClientInfrastructure('client-id');

      expect(result.esxiHosts.map((h) => h.name)).toEqual(['srv-client.cliente.com']);
    });

    it('returns stub esxiHosts for ONDRA internal client without calling InfraDoc', async () => {
      clientsService.findClientMeta.mockResolvedValue({ isInternal: true, infradocId: null });
      taskConfigService.findOne.mockResolvedValue({
        ondraOwnedHosts: ['srv1-cloud.ondravirtual.com.ar'],
      } as any);

      const result = await service.getClientInfrastructure('ondra-id');

      expect(result.esxiHosts).toHaveLength(1);
      expect(result.esxiHosts[0].name).toBe('srv1-cloud.ondravirtual.com.ar');
      expect(result.windowsVMs).toEqual([]);
      expect(infradocAssetsService.getAssets).not.toHaveBeenCalled();
    });

    it('returns empty esxiHosts for ONDRA when ondraOwnedHosts not configured', async () => {
      clientsService.findClientMeta.mockResolvedValue({ isInternal: true, infradocId: null });
      taskConfigService.findOne.mockResolvedValue(null);

      const result = await service.getClientInfrastructure('ondra-id');

      expect(result.esxiHosts).toEqual([]);
    });
  });
});
