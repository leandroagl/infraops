import { Test } from '@nestjs/testing';

import { UserRole } from '../users/user-role.enum';
import { PrtgController } from './prtg.controller';
import { PrtgProbesService } from './prtg-probes.service';
import { PrtgMutesService } from './prtg-mutes.service';

describe('PrtgController', () => {
  let controller: PrtgController;
  const probes = { getAvailableProbes: jest.fn(), findAll: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() };
  const mutes = { findAll: jest.fn(), mute: jest.fn(), unmute: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      controllers: [PrtgController],
      providers: [
        { provide: PrtgProbesService, useValue: probes },
        { provide: PrtgMutesService, useValue: mutes },
      ],
    }).compile();
    controller = module.get(PrtgController);
  });

  const rolesOf = (method: keyof PrtgController) =>
    Reflect.getMetadata('roles', PrtgController.prototype[method]);

  it('role matrix', () => {
    expect(rolesOf('availableProbes')).toEqual([UserRole.ADMIN]);
    expect(rolesOf('findProbes')).toEqual([UserRole.ADMIN, UserRole.TL]);
    expect(rolesOf('createProbe')).toEqual([UserRole.ADMIN]);
    expect(rolesOf('updateProbe')).toEqual([UserRole.ADMIN]);
    expect(rolesOf('removeProbe')).toEqual([UserRole.ADMIN]);
    expect(rolesOf('findMutes')).toEqual([UserRole.ADMIN, UserRole.TL]);
    expect(rolesOf('mute')).toEqual([UserRole.ADMIN, UserRole.TL]);
    expect(rolesOf('unmute')).toEqual([UserRole.ADMIN, UserRole.TL]);
  });

  it('delegates probe routes', async () => {
    probes.findAll.mockResolvedValue([]);
    expect(await controller.findProbes()).toEqual([]);
    const dto = { probeObjid: 1, probeName: 'P', clientId: 'c' };
    await controller.createProbe(dto);
    expect(probes.create).toHaveBeenCalledWith(dto);
    await controller.updateProbe('a', { autoTicket: true });
    expect(probes.update).toHaveBeenCalledWith('a', { autoTicket: true });
    await controller.removeProbe('a');
    expect(probes.remove).toHaveBeenCalledWith('a');
  });

  it('availableProbes is declared before the :id routes', async () => {
    probes.getAvailableProbes.mockResolvedValue([{ objid: 1 }]);
    expect(await controller.availableProbes()).toEqual([{ objid: 1 }]);
    const names = Object.getOwnPropertyNames(PrtgController.prototype);
    expect(names.indexOf('availableProbes')).toBeLessThan(names.indexOf('updateProbe'));
  });

  it('mute passes current user id', async () => {
    await controller.mute({ sensorObjid: 5, sensorName: 'Ping', deviceName: 'SRV', reason: 'x' }, { sub: 'u1' } as never);
    expect(mutes.mute).toHaveBeenCalledWith(5, 'Ping', 'SRV', 'x', 'u1');
  });

  it('unmute delegates with numeric id', async () => {
    await controller.unmute(5);
    expect(mutes.unmute).toHaveBeenCalledWith(5);
  });
});
