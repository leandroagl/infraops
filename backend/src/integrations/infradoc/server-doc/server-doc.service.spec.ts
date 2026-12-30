import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ClientsService } from '../../../clients/clients.service';
import { IntegrationConfigService } from '../../../integration-config/integration-config.service';
import { TaskConfigService } from '../../../task-config/task-config.service';
import { InfradocAssetsService, RawInfradocAsset } from '../infradoc-assets.service';
import { ServerDocService } from './server-doc.service';

describe('ServerDocService', () => {
  let service: ServerDocService;
  let clientsService: { findClientMeta: jest.Mock };
  let assets: { getAssets: jest.Mock; getInterfaces: jest.Mock };
  let taskConfig: { findOne: jest.Mock };

  const server = (o: Partial<RawInfradocAsset> = {}): RawInfradocAsset => ({
    asset_id: '2',
    asset_name: 'host1.kemini',
    asset_type: 'Server',
    asset_make: 'Lenovo',
    asset_model: 'SR650',
    asset_os: 'VMware ESXi 7.0 U3',
    asset_description: null,
    asset_serial: 'J30A2F1K',
    asset_purchase_date: '2021-03-10',
    asset_warranty_expire: '2026-03-10',
    asset_client_id: '2',
    interface_ip: '192.168.0.104',
    interface_name: null,
    asset_uri: 'https://x:694',
    asset_uri_2: 'https://x:344',
    asset_archived_at: null,
    asset_specs: { cpu: '2x Xeon Silver', ram_gb: 128, storage: '4x 1.2TB' },
    tags: [],
    ...o,
  });

  const vm = (name: string, vmHost: string | number): RawInfradocAsset =>
    server({ asset_id: `vm-${name}`, asset_name: name, asset_type: 'Virtual Machine', asset_specs: { vm_host: vmHost } });

  const ifaces = [
    { interface_id: '2', interface_name: 'vmk0', interface_ip: '192.168.0.104', interface_primary: '1' },
    { interface_id: '3', interface_name: 'XClarity', interface_ip: '192.168.0.105', interface_primary: '0' },
  ];

  beforeEach(async () => {
    clientsService = { findClientMeta: jest.fn().mockResolvedValue({ isInternal: false, infradocId: 42 }) };
    assets = { getAssets: jest.fn().mockResolvedValue([]), getInterfaces: jest.fn().mockResolvedValue(ifaces) };
    taskConfig = { findOne: jest.fn().mockResolvedValue({ ondraOwnedHosts: [] }) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServerDocService,
        { provide: ClientsService, useValue: clientsService },
        { provide: InfradocAssetsService, useValue: assets },
        { provide: TaskConfigService, useValue: taskConfig },
        {
          provide: IntegrationConfigService,
          useValue: { getInfraDocConfigDecrypted: jest.fn().mockResolvedValue({ url: 'https://doc.ondra.test/', apiKey: 'k' }) },
        },
      ],
    }).compile();
    service = module.get(ServerDocService);
  });

  it('lanza NotFoundException si el cliente no existe', async () => {
    clientsService.findClientMeta.mockResolvedValue(null);
    await expect(service.getForClient('uuid-x')).rejects.toThrow(NotFoundException);
  });

  it('devuelve [] para el cliente interno de ONDRA', async () => {
    clientsService.findClientMeta.mockResolvedValue({ isInternal: true, infradocId: 1 });
    await expect(service.getForClient('uuid-ondra')).resolves.toEqual([]);
    expect(assets.getAssets).not.toHaveBeenCalled();
  });

  it('solo incluye servers (case-insensitive) y excluye los ondraOwnedHosts', async () => {
    taskConfig.findOne.mockResolvedValue({ ondraOwnedHosts: ['esxi-ondra'] });
    assets.getAssets.mockResolvedValue([
      server(),
      server({ asset_id: '9', asset_name: 'esxi-ondra', asset_type: 'server' }),
      server({ asset_id: '10', asset_name: 'NAS01', asset_type: 'NAS' }),
    ]);

    const result = await service.getForClient('uuid-1');

    expect(result.map((d) => d.name)).toEqual(['host1.kemini']);
  });

  it('mapea la ficha completa de un ESXi', async () => {
    assets.getAssets.mockResolvedValue([server(), vm('SQL02', '2')]);

    const [doc] = await service.getForClient('uuid-1');

    expect(doc).toEqual({
      assetId: 2,
      name: 'host1.kemini',
      kind: 'esxi',
      make: 'Lenovo',
      model: 'SR650',
      os: 'VMware ESXi 7.0 U3',
      serial: 'J30A2F1K',
      cpu: '2x Xeon Silver',
      ramGb: '128',
      storage: '4x 1.2TB',
      purchaseDate: '2021-03-10',
      warrantyExpire: '2026-03-10',
      primaryIp: '192.168.0.104',
      primaryIfaceName: 'vmk0',
      bmcIp: '192.168.0.105',
      bmcType: 'xClarity',
      vmwareUrl: { url: 'https://x:344', port: 344 },
      bmcUrl: { url: 'https://x:694', port: 694 },
      linkedVms: ['SQL02'],
      missing: [],
      warnings: [],
      infradocUrl: 'https://doc.ondra.test/agent/asset.php?client_id=2&asset_id=2',
    });
    expect(assets.getInterfaces).toHaveBeenCalledWith(2);
  });

  it('vincula VMs por id o por nombre del host sin distinguir mayúsculas', async () => {
    assets.getAssets.mockResolvedValue([
      server(),
      vm('SQL02', '2'),
      vm('DC01', 'HOST1.KEMINI'),
      vm('OTRA', '999'),
    ]);

    const [doc] = await service.getForClient('uuid-1');

    expect(doc.linkedVms).toEqual(['SQL02', 'DC01']);
  });

  it('calcula faltantes, avisos y tipo Hyper-V', async () => {
    assets.getAssets.mockResolvedValue([
      server({
        asset_os: 'Windows Server 2019',
        tags: [{ tag_name: 'Hyper-V' }],
        asset_specs: {},
        asset_warranty_expire: null,
        asset_uri: 'https://x:344',
        asset_uri_2: 'https://x:693',
      }),
    ]);

    const [doc] = await service.getForClient('uuid-1');

    expect(doc.kind).toBe('hyperv');
    expect(doc.missing).toEqual(['cpu', 'ram', 'storage', 'warrantyExpire', 'linkedVms']);
    expect(doc.warnings).toEqual(['URL_ORDER', 'BMC_PORT_CONVENTION']);
  });

  it('si getInterfaces falla, IPs en null sin contarlas como faltante', async () => {
    assets.getAssets.mockResolvedValue([server(), vm('SQL02', '2')]);
    assets.getInterfaces.mockRejectedValue(new Error('timeout'));

    const [doc] = await service.getForClient('uuid-1');

    expect(doc.primaryIp).toBeNull();
    expect(doc.bmcIp).toBeNull();
    expect(doc.missing).toEqual([]);
  });

  it('un host sin interfaz BMC cuenta bmcIp como faltante', async () => {
    assets.getAssets.mockResolvedValue([server(), vm('SQL02', '2')]);
    assets.getInterfaces.mockResolvedValue([ifaces[0]]);

    const [doc] = await service.getForClient('uuid-1');

    expect(doc.missing).toEqual(['bmcIp']);
  });
});
