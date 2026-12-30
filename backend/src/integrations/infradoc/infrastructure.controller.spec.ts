import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { InfrastructureController } from './infrastructure.controller';
import { InfrastructureService } from './infrastructure.service';
import { ClientInfrastructureDto } from './dto/client-infrastructure.dto';
import { ServerDocService } from './server-doc/server-doc.service';
import { AccessProbeService } from './server-doc/access-probe.service';
import { RouterDocService } from './router-doc/router-doc.service';
import { NasDocService } from './nas-doc/nas-doc.service';

describe('InfrastructureController', () => {
  let controller: InfrastructureController;
  let infrastructureService: {
    getClientInfrastructure: jest.Mock;
    getSecurityLicenses: jest.Mock;
    getUpsAssets: jest.Mock;
  };
  let serverDocService: { getForClient: jest.Mock };
  let accessProbeService: { probeAsset: jest.Mock; probeRouterAsset: jest.Mock; probeNasAsset: jest.Mock };
  let routerDocService: { getForClient: jest.Mock };
  let nasDocService: { getForClient: jest.Mock };

  const makeInfrastructure = (): ClientInfrastructureDto => ({
    esxiHosts: [
      {
        assetId: 1,
        name: 'ESXI-01',
        ip: '10.0.1.5',
        bmcIp: null,
        bmcType: null,
        os: 'VMware ESXi 7.0',
        make: 'Dell',
        model: 'R640',
        uri1: null,
        uri2: null,
      },
    ],
    windowsVMs: [],
    domainControllers: [
      { assetId: 2, name: 'VM-DC01', ip: null, bmcIp: null, bmcType: null, os: 'Windows Server 2019', make: null, model: null, uri1: null, uri2: null },
    ],
    linuxVMs: [],
    nas: [],
    routers: [
      {
        assetId: 3,
        name: 'MikroTik-01',
        ip: '10.0.1.1',
        bmcIp: null,
        bmcType: null,
        os: null,
        make: 'MikroTik',
        model: 'CCR1009',
        uri1: null,
        uri2: null,
      },
    ],
  });

  beforeEach(async () => {
    infrastructureService = {
      getClientInfrastructure: jest.fn(),
      getSecurityLicenses: jest.fn(),
      getUpsAssets: jest.fn(),
    };
    serverDocService = { getForClient: jest.fn() };
    accessProbeService = { probeAsset: jest.fn(), probeRouterAsset: jest.fn(), probeNasAsset: jest.fn() };
    routerDocService = { getForClient: jest.fn() };
    nasDocService = { getForClient: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [InfrastructureController],
      providers: [
        { provide: InfrastructureService, useValue: infrastructureService },
        { provide: ServerDocService, useValue: serverDocService },
        { provide: AccessProbeService, useValue: accessProbeService },
        { provide: RouterDocService, useValue: routerDocService },
        { provide: NasDocService, useValue: nasDocService },
        { provide: JwtAuthGuard, useValue: { canActivate: () => true } },
      ],
    }).compile();

    controller = module.get<InfrastructureController>(InfrastructureController);
  });

  it('devuelve la infraestructura del cliente', async () => {
    const expected = makeInfrastructure();
    infrastructureService.getClientInfrastructure.mockResolvedValue(expected);

    const result = await controller.getClientInfrastructure('uuid-1');

    expect(result).toEqual(expected);
    expect(infrastructureService.getClientInfrastructure).toHaveBeenCalledWith(
      'uuid-1',
    );
  });

  it('propaga NotFoundException cuando el servicio la lanza', async () => {
    infrastructureService.getClientInfrastructure.mockRejectedValue(
      new NotFoundException('Cliente no encontrado'),
    );

    await expect(
      controller.getClientInfrastructure('uuid-no-existe'),
    ).rejects.toThrow(NotFoundException);
  });

  describe('getSecurityLicenses', () => {
    it('devuelve las licencias de seguridad del cliente', async () => {
      const licenses = [
        {
          infradocSoftwareId: 7,
          productName: 'Kaspersky Endpoint Security Cloud',
          version: null,
          licenseType: 'Device',
          seats: 25,
          expiresAt: '2027-03-15',
        },
      ];
      infrastructureService.getSecurityLicenses.mockResolvedValue(licenses);

      const result = await controller.getSecurityLicenses('uuid-1');

      expect(result).toEqual(licenses);
      expect(infrastructureService.getSecurityLicenses).toHaveBeenCalledWith('uuid-1');
    });

    it('propaga NotFoundException cuando el servicio la lanza', async () => {
      infrastructureService.getSecurityLicenses.mockRejectedValue(
        new NotFoundException('Cliente no encontrado'),
      );

      await expect(controller.getSecurityLicenses('uuid-no-existe')).rejects.toThrow(NotFoundException);
    });
  });

  describe('getUpsAssets', () => {
    it('delega en el service con el clientId', async () => {
      const ups = [
        { assetId: 20, name: 'UPS Rack Principal', batteryInstalled: '2025-06-01', watts: 900, va: 1500 },
      ];
      infrastructureService.getUpsAssets.mockResolvedValue(ups);

      const result = await controller.getUpsAssets('uuid-1');

      expect(result).toEqual(ups);
      expect(infrastructureService.getUpsAssets).toHaveBeenCalledWith('uuid-1');
    });
  });
  describe('getServerDoc', () => {
    it('delega en ServerDocService con el clientId', async () => {
      serverDocService.getForClient.mockResolvedValue([{ assetId: 2 }]);

      const result = await controller.getServerDoc('uuid-1');

      expect(result).toEqual([{ assetId: 2 }]);
      expect(serverDocService.getForClient).toHaveBeenCalledWith('uuid-1');
    });
  });
  describe('getRouterDoc', () => {
    it('delega en RouterDocService con el clientId', async () => {
      const dto = { routers: [], haPairs: [] };
      routerDocService.getForClient.mockResolvedValue(dto);

      await expect(controller.getRouterDoc('uuid-1')).resolves.toBe(dto);
      expect(routerDocService.getForClient).toHaveBeenCalledWith('uuid-1');
    });
  });
  describe('getNasDoc', () => {
    it('delega en NasDocService con el clientId', async () => {
      nasDocService.getForClient.mockResolvedValue([{ assetId: 7 }]);

      await expect(controller.getNasDoc('uuid-1')).resolves.toEqual([{ assetId: 7 }]);
      expect(nasDocService.getForClient).toHaveBeenCalledWith('uuid-1');
    });
  });
  describe('probeAccess', () => {
    it('delega en AccessProbeService con el assetId', async () => {
      const probes = [{ kind: 'bmc', port: 694, reachable: true, ms: 120 }];
      accessProbeService.probeAsset.mockResolvedValue(probes);

      await expect(controller.probeAccess(2)).resolves.toEqual(probes);
      expect(accessProbeService.probeAsset).toHaveBeenCalledWith(2);
    });
  });
  describe('probeRouterAccess', () => {
    it('delega en AccessProbeService.probeRouterAsset con el assetId', async () => {
      const probe = { assetId: 15, reachable: true, ms: 80, resolvedIp: '181.1.1.10' };
      accessProbeService.probeRouterAsset.mockResolvedValue(probe);

      await expect(controller.probeRouterAccess(15)).resolves.toEqual(probe);
      expect(accessProbeService.probeRouterAsset).toHaveBeenCalledWith(15);
    });
  });
  describe('probeNasAccess', () => {
    it('delega en AccessProbeService.probeNasAsset con el assetId', async () => {
      const probe = { assetId: 7, port: 808, reachable: true, ms: 90 };
      accessProbeService.probeNasAsset.mockResolvedValue(probe);

      await expect(controller.probeNasAccess(7)).resolves.toEqual(probe);
      expect(accessProbeService.probeNasAsset).toHaveBeenCalledWith(7);
    });
  });
});
