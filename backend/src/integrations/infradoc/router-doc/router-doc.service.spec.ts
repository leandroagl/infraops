import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ClientsService } from '../../../clients/clients.service';
import { IntegrationConfigService } from '../../../integration-config/integration-config.service';
import { InfradocAssetsService, RawInfradocAsset } from '../infradoc-assets.service';
import { RouterDocService } from './router-doc.service';
import { RawInfradocNetwork } from './router-doc.types';

describe('RouterDocService', () => {
  let service: RouterDocService;
  let clientsService: { findClientMeta: jest.Mock };
  let assets: { getAssets: jest.Mock; getNetworks: jest.Mock; getLocations: jest.Mock };

  const asset = (o: Partial<RawInfradocAsset> = {}): RawInfradocAsset => ({
    asset_id: '10',
    asset_name: 'RT-01',
    asset_type: 'Firewall/Router',
    asset_make: 'Mikrotik',
    asset_model: 'RB4011',
    asset_os: '7.16',
    asset_description: null,
    asset_purchase_date: '2024-01-01',
    asset_client_id: '42',
    asset_location_id: '3',
    interface_ip: '192.168.1.1',
    interface_name: 'ether1',
    asset_uri: null,
    asset_uri_2: null,
    asset_archived_at: null,
    tags: [],
    ...o,
  });

  const network = (o: Partial<RawInfradocNetwork> = {}): RawInfradocNetwork => ({
    network_id: '1',
    network_name: 'LAN',
    network_type: 'LAN',
    network: '192.168.1.0/24',
    network_vlan: null,
    network_subnet: '255.255.255.0',
    network_gateway: '192.168.1.1',
    network_dhcp_range: '192.168.1.100-192.168.1.200',
    network_primary_dns: '192.168.1.1',
    network_location_id: '3',
    network_client_id: '42',
    ...o,
  });

  beforeEach(async () => {
    clientsService = { findClientMeta: jest.fn().mockResolvedValue({ isInternal: false, infradocId: 42 }) };
    assets = {
      getAssets: jest.fn().mockResolvedValue([]),
      getNetworks: jest.fn().mockResolvedValue([]),
      getLocations: jest.fn().mockResolvedValue([{ location_id: '3', location_name: 'Central' }]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RouterDocService,
        { provide: ClientsService, useValue: clientsService },
        { provide: InfradocAssetsService, useValue: assets },
        {
          provide: IntegrationConfigService,
          useValue: { getInfraDocConfigDecrypted: jest.fn().mockResolvedValue({ url: 'https://doc.ondra.test/', apiKey: 'k' }) },
        },
      ],
    }).compile();
    service = module.get(RouterDocService);
  });

  it('lanza NotFoundException si el cliente no existe', async () => {
    clientsService.findClientMeta.mockResolvedValue(null);
    await expect(service.getForClient('uuid-x')).rejects.toThrow(NotFoundException);
  });

  it('lanza NotFoundException si el cliente no tiene infradocId', async () => {
    clientsService.findClientMeta.mockResolvedValue({ isInternal: false, infradocId: null });
    await expect(service.getForClient('uuid-x')).rejects.toThrow(NotFoundException);
  });

  it('cliente interno → DTO vacío sin llamar a InfraDoc', async () => {
    clientsService.findClientMeta.mockResolvedValue({ isInternal: true, infradocId: 1 });
    await expect(service.getForClient('uuid-x')).resolves.toEqual({
      routers: [],
      haPairs: [],
      networks: [],
      networkMissing: [],
      networkErrors: [],
      networkWarnings: [],
      networkLoadError: false,
    });
    expect(assets.getAssets).not.toHaveBeenCalled();
  });

  it('router simple: entrada con link a InfraDoc, sin pedir URL', async () => {
    assets.getAssets.mockResolvedValue([asset(), asset({ asset_id: '99', asset_type: 'Server' })]);

    const dto = await service.getForClient('uuid-1');

    expect(dto.routers).toHaveLength(1);
    expect(dto.routers[0]).toMatchObject({
      assetId: 10,
      kind: 'mikrotik',
      firmware: '7.16',
      ip: '192.168.1.1',
      url: null,
      locationId: 3,
      missing: [],
      infradocUrl: 'https://doc.ondra.test/agent/asset.php?client_id=42&asset_id=10',
    });
  });

  it('par HA tagueado sale en haPairs y no en routers', async () => {
    assets.getAssets.mockResolvedValue([
      asset({ asset_id: '15', tags: [{ tag_name: 'HA Master' }], asset_uri: 'https://cli-master.ddns.net' }),
      asset({ asset_id: '16', tags: [{ tag_name: 'HA Backup' }], asset_uri: 'https://cli-backup.ddns.net' }),
    ]);

    const dto = await service.getForClient('uuid-1');

    expect(dto.routers).toEqual([]);
    expect(dto.haPairs).toHaveLength(1);
    expect(dto.haPairs[0].locationName).toBe('Central');
    expect(dto.haPairs[0].master?.url).toBe('https://cli-master.ddns.net');
    expect(dto.haPairs[0].backup?.assetId).toBe(16);
  });

  it('UniFi sin URL → missing incluye url', async () => {
    assets.getAssets.mockResolvedValue([asset({ asset_make: 'Unifi' })]);

    const dto = await service.getForClient('uuid-1');

    expect(dto.routers[0].kind).toBe('unifi');
    expect(dto.routers[0].missing).toContain('url');
  });

  it('MikroTik simple con asset_uri → url null (no aplica)', async () => {
    assets.getAssets.mockResolvedValue([asset({ asset_uri: 'https://x' })]);

    const dto = await service.getForClient('uuid-1');

    expect(dto.routers[0].url).toBeNull();
  });

  it('networks rechaza → networkLoadError, routers igual presentes', async () => {
    assets.getAssets.mockResolvedValue([asset()]);
    assets.getNetworks.mockRejectedValue(new Error('boom'));

    const dto = await service.getForClient('uuid-1');

    expect(dto.networkLoadError).toBe(true);
    expect(dto.routers).toHaveLength(1);
    expect(dto.networks).toEqual([]);
    expect(dto.networkMissing).toEqual([]);
  });

  it('Modem/ONT presente → sin faltante wan', async () => {
    assets.getAssets.mockResolvedValue([asset(), asset({ asset_id: '20', asset_type: 'Modem/ONT', interface_ip: null })]);
    assets.getNetworks.mockResolvedValue([network()]);

    const dto = await service.getForClient('uuid-1');

    expect(dto.networkMissing.map((m) => m.key)).not.toContain('wan');
  });

  it('sin Modem/ONT ni red WAN → faltante wan; gateway del router marcado', async () => {
    assets.getAssets.mockResolvedValue([asset()]);
    assets.getNetworks.mockResolvedValue([network()]);

    const dto = await service.getForClient('uuid-1');

    expect(dto.networkMissing.map((m) => m.key)).toEqual(['wan']);
    expect(dto.networks[0].networks[0].gatewayIsRouter).toBe(true);
  });

  it('IP repetida entre assets de la misma sede → error', async () => {
    assets.getAssets.mockResolvedValue([
      asset(),
      asset({ asset_id: '30', asset_name: 'DVR', asset_type: 'Other', interface_ip: '192.168.1.1' }),
    ]);

    const dto = await service.getForClient('uuid-1');

    expect(dto.networkErrors.map((e) => e.code)).toEqual(['IP_DUPLICATE']);
  });
});
