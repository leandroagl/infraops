import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ClientsService } from '../../../clients/clients.service';
import { IntegrationConfigService } from '../../../integration-config/integration-config.service';
import { InfradocAssetsService, RawInfradocAsset } from '../infradoc-assets.service';
import { RawInfradocNetwork } from '../router-doc/router-doc.types';
import { NasDocService } from './nas-doc.service';

describe('NasDocService', () => {
  let service: NasDocService;
  let clientsService: { findClientMeta: jest.Mock };
  let assets: { getAssets: jest.Mock; getNetworks: jest.Mock };

  const nas = (o: Partial<RawInfradocAsset> = {}): RawInfradocAsset => ({
    asset_id: '7',
    asset_name: 'NAS-ACME',
    asset_type: 'NAS',
    asset_make: 'QNAP',
    asset_model: 'TS-464',
    asset_os: 'QTS 5.2',
    asset_description: null,
    asset_serial: 'Q238I12345',
    asset_purchase_date: '2022-01-10',
    asset_client_id: '3',
    interface_ip: '192.168.1.20',
    interface_name: 'eth0',
    interface_mac: '24:5E:BE:0A:11:22',
    interface_network_id: '12',
    asset_uri: 'nas.ddns.net:808',
    asset_uri_2: null,
    asset_archived_at: null,
    asset_specs: { drive_bays: '4', drives: '4', usable_tb: '10,9', raid: 'RAID 5', ports: '2' },
    tags: [],
    ...o,
  });

  const network = (id: string, name: string): RawInfradocNetwork => ({
    network_id: id, network_name: name, network_type: 'LAN', network: '192.168.1.0/24', network_vlan: null,
    network_subnet: null, network_gateway: null, network_dhcp_range: null, network_primary_dns: null,
    network_location_id: null, network_client_id: '3',
  });

  beforeEach(async () => {
    clientsService = { findClientMeta: jest.fn().mockResolvedValue({ isInternal: false, infradocId: 42 }) };
    assets = {
      getAssets: jest.fn().mockResolvedValue([nas()]),
      getNetworks: jest.fn().mockResolvedValue([network('12', 'LAN')]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NasDocService,
        { provide: ClientsService, useValue: clientsService },
        { provide: InfradocAssetsService, useValue: assets },
        {
          provide: IntegrationConfigService,
          useValue: { getInfraDocConfigDecrypted: jest.fn().mockResolvedValue({ url: 'https://doc.ondra.test/', apiKey: 'k' }) },
        },
      ],
    }).compile();
    service = module.get(NasDocService);
  });

  it('lanza NotFoundException si el cliente no existe', async () => {
    clientsService.findClientMeta.mockResolvedValue(null);
    await expect(service.getForClient('uuid-x')).rejects.toThrow(NotFoundException);
  });

  it('devuelve [] para el cliente interno de ONDRA', async () => {
    clientsService.findClientMeta.mockResolvedValue({ isInternal: true, infradocId: 1 });
    await expect(service.getForClient('uuid-x')).resolves.toEqual([]);
  });

  it('incluye NAS por tipo y Servers marca QNAP; excluye otros servers', async () => {
    assets.getAssets.mockResolvedValue([
      nas(),
      nas({ asset_id: '8', asset_name: 'QNAP-LEGADO', asset_type: 'Server', asset_make: 'QNAP' }),
      nas({ asset_id: '9', asset_name: 'host1', asset_type: 'Server', asset_make: 'Dell' }),
    ]);
    const docs = await service.getForClient('uuid-1');
    expect(docs.map((d) => d.assetId)).toEqual([7, 8]);
  });

  it('mapea specs numéricos (coma decimal incluida) y la ficha completa no tiene faltantes', async () => {
    const [doc] = await service.getForClient('uuid-1');
    expect(doc).toEqual(
      expect.objectContaining({
        driveBays: 4, drives: 4, drivesText: '4', rawTb: null, usableTb: 10.9, raid: 'RAID 5', ports: 2,
        ip: '192.168.1.20', mac: '24:5E:BE:0A:11:22', networkName: 'LAN', url: 'nas.ddns.net:808',
        missing: [], errors: [], warnings: [],
        infradocUrl: 'https://doc.ondra.test/agent/asset.php?client_id=3&asset_id=7',
      }),
    );
  });

  it('discos como texto: cuenta los discos, guarda el texto y lee el bruto informativo', async () => {
    assets.getAssets.mockResolvedValue([
      nas({ asset_specs: { drive_bays: '4', drives: '2 x 1.8 TB', raw_tb: '3.6', usable_tb: '3.4', raid: 'RAID 0', ports: '2' } }),
    ]);
    const [doc] = await service.getForClient('uuid-1');
    expect(doc).toEqual(expect.objectContaining({ drives: 2, drivesText: '2 x 1.8 TB', rawTb: 3.6, usableTb: 3.4, missing: [] }));
  });

  it('discos sin cantidad interpretable: muestra el texto y cuenta drives como faltante', async () => {
    assets.getAssets.mockResolvedValue([
      nas({ asset_specs: { drive_bays: '4', drives: 'varios', usable_tb: '3.4', raid: 'RAID 0', ports: '2' } }),
    ]);
    const [doc] = await service.getForClient('uuid-1');
    expect(doc).toEqual(expect.objectContaining({ drives: null, drivesText: 'varios', missing: ['drives'] }));
  });

  it.each([['0'], [''], ['99']])('interface_network_id %p sin red conocida → network faltante', async (netId) => {
    assets.getAssets.mockResolvedValue([nas({ interface_network_id: netId })]);
    const [doc] = await service.getForClient('uuid-1');
    expect(doc.networkName).toBeNull();
    expect(doc.missing).toEqual(['network']);
  });

  it('si no se pueden leer las redes, la red no cuenta como faltante', async () => {
    assets.getNetworks.mockRejectedValue(new Error('boom'));
    const [doc] = await service.getForClient('uuid-1');
    expect(doc.networkName).toBeNull();
    expect(doc.missing).toEqual([]);
  });

  it('calcula error y aviso', async () => {
    assets.getAssets.mockResolvedValue([
      nas({ asset_specs: { drive_bays: '2', drives: '4', usable_tb: '3.6', raid: 'RAID 1', ports: '2' }, asset_uri: 'nas.ddns.net:8080' }),
    ]);
    const [doc] = await service.getForClient('uuid-1');
    expect(doc.errors).toEqual(['DRIVES_EXCEED_BAYS']);
    expect(doc.warnings).toEqual(['URL_PORT_CONVENTION']);
  });
});
