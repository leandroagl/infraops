import { UserRole } from '../users/user-role.enum';
import { VeeamControlController } from './veeam-control.controller';

describe('VeeamControlController', () => {
  it('delega en el servicio con el id de la tarea', async () => {
    const dto = { server: null, vmwareAvailable: false, jobs: [], outsideVms: [], docMissing: [] };
    const service = { getForTask: jest.fn().mockResolvedValue(dto) };
    const ctrl = new VeeamControlController(service as never);
    await expect(ctrl.get('t1')).resolves.toBe(dto);
    expect(service.getForTask).toHaveBeenCalledWith('t1');
  });

  it('permite ADMIN, TL, TECHNICIAN y COORDINATOR', () => {
    const roles = Reflect.getMetadata('roles', VeeamControlController.prototype.get);
    expect(roles).toEqual([UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN, UserRole.COORDINATOR]);
  });
});
