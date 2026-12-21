import { Test, TestingModule } from '@nestjs/testing';
import { BadGatewayException } from '@nestjs/common';
import { VmwareController } from './vmware.controller';
import { VmwareService } from './vmware.service';
import { VmwareHealthResult } from './dto/vmware-health-result.dto';
import { UserRole } from '../../users/user-role.enum';

const MOCK_RESULT: VmwareHealthResult = {
  host: {
    name: 'esxi01', esxiVersion: 'VMware ESXi 7.0.3', uptimeHours: 100,
    cpuUsagePct: 20, memUsagePct: 50,
    overallStatus: 'green', hardwareAlerts: [],
  },
  datastores: [],
  vms: { poweredOn: 3, poweredOff: 1, suspended: 0, snapshotTotal: 0, snapshots: [], toolsNotOk: 0 },
  network: { vswitchErrors: [], nicsFailed: [], nicsOnline: [] },
  collectedAt: '2026-06-29T00:00:00.000Z',
};

describe('VmwareController', () => {
  let controller: VmwareController;
  let vmwareService: { runHealthCheckForAsset: jest.Mock };

  beforeEach(async () => {
    vmwareService = { runHealthCheckForAsset: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [VmwareController],
      providers: [{ provide: VmwareService, useValue: vmwareService }],
    }).compile();
    controller = module.get<VmwareController>(VmwareController);
  });

  it('recibe solo el assetId (la URL se lee de InfraDoc) y retorna el resultado', async () => {
    vmwareService.runHealthCheckForAsset.mockResolvedValue(MOCK_RESULT);
    const result = await controller.healthCheck(42);
    expect(vmwareService.runHealthCheckForAsset).toHaveBeenCalledWith(42);
    expect(result).toEqual(MOCK_RESULT);
  });

  it('propaga BadGatewayException del service', async () => {
    vmwareService.runHealthCheckForAsset.mockRejectedValue(new BadGatewayException('Error'));
    await expect(controller.healthCheck(42)).rejects.toThrow(BadGatewayException);
  });

  it('exige rol ADMIN, TL o TECHNICIAN', () => {
    const roles = Reflect.getMetadata('roles', VmwareController.prototype.healthCheck) as UserRole[];
    expect(roles).toEqual([UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN]);
  });
});
