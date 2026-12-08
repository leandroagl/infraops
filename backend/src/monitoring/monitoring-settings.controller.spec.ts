import { BadRequestException } from '@nestjs/common';
import { MonitoringSettingsController } from './monitoring-settings.controller';
import { UserRole } from '../users/user-role.enum';

describe('MonitoringSettingsController', () => {
  const svc = { get: jest.fn().mockResolvedValue({}), patch: jest.fn().mockResolvedValue({}) };
  const controller = new MonitoringSettingsController(svc as never);

  beforeEach(() => jest.clearAllMocks());

  it('get normalizes the source case-insensitively', async () => {
    await controller.get('backup');
    expect(svc.get).toHaveBeenCalledWith('BACKUP');
  });

  it('patch forwards source and dto', async () => {
    await controller.patch('backup', { tagIds: [1] });
    expect(svc.patch).toHaveBeenCalledWith('BACKUP', { tagIds: [1] });
  });

  it('NETWORK and EXPIRATION -> 400 until Phase 2', () => {
    expect(() => controller.get('network')).toThrow(BadRequestException);
    expect(() => controller.patch('expiration', {})).toThrow('Se configura en Admin hasta la Fase 2');
    expect(svc.get).not.toHaveBeenCalled();
    expect(svc.patch).not.toHaveBeenCalled();
  });

  it('invalid source -> 400', () => {
    expect(() => controller.get('foo')).toThrow(BadRequestException);
    expect(() => controller.patch('foo', {})).toThrow(BadRequestException);
  });

  it('is ADMIN only', () => {
    expect(Reflect.getMetadata('roles', MonitoringSettingsController)).toEqual([UserRole.ADMIN]);
  });
});
