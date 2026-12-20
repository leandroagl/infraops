import type { JwtPayload } from '../auth/auth.types';
import { BadRequestException } from '@nestjs/common';
import { MonitoringController } from './monitoring.controller';
import { UserRole } from '../users/user-role.enum';

describe('MonitoringController', () => {
  const svc = {
    getSource: jest.fn().mockResolvedValue({ ok: true }),
    createTicket: jest.fn().mockResolvedValue({ odooTicketId: 5 }),
  };
  const controller = new MonitoringController(svc as never);

  beforeEach(() => svc.getSource.mockClear());

  it('normalizes the source case-insensitively', async () => {
    await controller.getSource('backup');
    expect(svc.getSource).toHaveBeenCalledWith('BACKUP');
  });

  it('GET sources/prtg llega al service con PRTG', async () => {
    await controller.getSource('prtg');
    expect(svc.getSource).toHaveBeenCalledWith('PRTG');
  });

  it('invalid source -> 400', () => {
    expect(() => controller.getSource('foo')).toThrow(BadRequestException);
    expect(svc.getSource).not.toHaveBeenCalled();
  });

  it('GET sources/backup/snapshot delega en getBackupSnapshot', async () => {
    const getBackupSnapshot = jest.fn().mockResolvedValue({ ok: true, pendingClientIds: [] });
    Object.assign(svc, { getBackupSnapshot });
    await controller.getBackupSnapshot();
    expect(getBackupSnapshot).toHaveBeenCalled();
  });

  it('GET sources/backup/clients/:clientId delega en getBackupClient', async () => {
    const getBackupClient = jest.fn().mockResolvedValue({ ok: true });
    Object.assign(svc, { getBackupClient });
    await controller.getBackupClient('7b1f6a2e-0000-4000-8000-000000000001');
    expect(getBackupClient).toHaveBeenCalledWith('7b1f6a2e-0000-4000-8000-000000000001');
  });

  it('POST tickets delegates itemId from the body and the current user', async () => {
    await expect(controller.createTicket({ itemId: 'NETWORK:a1' }, { sub: 'user-1' } as JwtPayload))
      .resolves.toEqual({ odooTicketId: 5 });
    expect(svc.createTicket).toHaveBeenCalledWith('NETWORK:a1', 'user-1');
  });

  it('allows ADMIN, TL, TECHNICIAN, COORDINATOR', () => {
    const roles = Reflect.getMetadata('roles', MonitoringController);
    expect(roles).toEqual([UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN, UserRole.COORDINATOR]);
  });

  it('POST prtg/mutes delega en el service con el usuario actual (solo ADMIN/TL)', async () => {
    const mutePrtgSensor = jest.fn().mockResolvedValue(undefined);
    Object.assign(svc, { mutePrtgSensor });
    const dto = { sensorObjid: 1, sensorName: 'Ping', deviceName: 'SRV01' };
    await controller.mutePrtgSensor(dto, { sub: 'user-1' } as JwtPayload);
    expect(mutePrtgSensor).toHaveBeenCalledWith(dto, 'user-1');
    const roles = Reflect.getMetadata('roles', MonitoringController.prototype.mutePrtgSensor);
    expect(roles).toEqual([UserRole.ADMIN, UserRole.TL]);
  });
});
