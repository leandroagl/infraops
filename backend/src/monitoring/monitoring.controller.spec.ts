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

  it('invalid source -> 400', () => {
    expect(() => controller.getSource('foo')).toThrow(BadRequestException);
    expect(svc.getSource).not.toHaveBeenCalled();
  });

  it('POST tickets delegates itemId from the body', async () => {
    await expect(controller.createTicket({ itemId: 'NETWORK:a1' })).resolves.toEqual({ odooTicketId: 5 });
    expect(svc.createTicket).toHaveBeenCalledWith('NETWORK:a1');
  });

  it('allows ADMIN, TL, TECHNICIAN, COORDINATOR', () => {
    const roles = Reflect.getMetadata('roles', MonitoringController);
    expect(roles).toEqual([UserRole.ADMIN, UserRole.TL, UserRole.TECHNICIAN, UserRole.COORDINATOR]);
  });
});
