import { BadRequestException } from '@nestjs/common';
import { MonitoringController } from './monitoring.controller';
import { UserRole } from '../users/user-role.enum';

describe('MonitoringController', () => {
  const svc = { getSource: jest.fn().mockResolvedValue({ ok: true }) };
  const controller = new MonitoringController(svc as never);

  beforeEach(() => svc.getSource.mockClear());

  it('normalizes the source case-insensitively', async () => {
    await controller.getSource('backup');
    expect(svc.getSource).toHaveBeenCalledWith('BACKUP');
  });

  it('invalid source -> 400', () => {
    expect(() => controller.getSource('foo')).toThrow(BadRequestException);
    expect(svc.getSource).not.toHaveBeenCalled();
  });

  it('allows ADMIN, TL, TECHNICIAN, COORDINATOR', () => {
    const roles = Reflect.getMetadata('roles', MonitoringController);
    expect(roles).toEqual([UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN, UserRole.COORDINATOR]);
  });
});
