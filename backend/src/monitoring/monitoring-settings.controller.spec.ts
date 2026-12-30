import { BadRequestException } from '@nestjs/common';
import { MonitoringSettingsController } from './monitoring-settings.controller';
import { UserRole } from '../users/user-role.enum';

describe('MonitoringSettingsController', () => {
  const svc = { get: jest.fn().mockResolvedValue({}), patch: jest.fn().mockResolvedValue({}), getSchedules: jest.fn().mockResolvedValue([]) };
  const controller = new MonitoringSettingsController(svc as never);

  beforeEach(() => jest.clearAllMocks());

  it('schedules devuelve los horarios de los tickets automáticos', async () => {
    await controller.schedules();
    expect(svc.getSchedules).toHaveBeenCalled();
  });

  it('schedules se declara antes que :source (si no, Nest lo toma como fuente)', () => {
    const names = Object.getOwnPropertyNames(MonitoringSettingsController.prototype);
    expect(names.indexOf('schedules')).toBeLessThan(names.indexOf('get'));
  });

  it('get normalizes the source case-insensitively', async () => {
    await controller.get('backup');
    expect(svc.get).toHaveBeenCalledWith('BACKUP');
  });

  it('patch forwards source and dto', async () => {
    await controller.patch('backup', { tagIds: [1] });
    expect(svc.patch).toHaveBeenCalledWith('BACKUP', { tagIds: [1] });
  });

  it('accepts network', async () => {
    await controller.get('network');
    await controller.patch('NETWORK', { tagIds: [2] });
    expect(svc.get).toHaveBeenCalledWith('NETWORK');
    expect(svc.patch).toHaveBeenCalledWith('NETWORK', { tagIds: [2] });
  });

  it('accepts prtg', async () => {
    await controller.get('prtg');
    await controller.patch('PRTG', { tagIds: [3] });
    expect(svc.get).toHaveBeenCalledWith('PRTG');
    expect(svc.patch).toHaveBeenCalledWith('PRTG', { tagIds: [3] });
  });

  it('EXPIRATION -> 400', () => {
    expect(() => controller.get('expiration')).toThrow(BadRequestException);
    expect(() => controller.patch('expiration', {})).toThrow(BadRequestException);
    expect(svc.get).not.toHaveBeenCalled();
    expect(svc.patch).not.toHaveBeenCalled();
  });

  it('invalid source -> 400', () => {
    expect(() => controller.get('foo')).toThrow(BadRequestException);
    expect(() => controller.patch('foo', {})).toThrow(BadRequestException);
  });

  it('invalid source message lists backup, network and prtg', () => {
    expect(() => controller.get('foo')).toThrow('Fuente inválida: foo. Use backup, network o prtg');
  });

  it('is ADMIN only', () => {
    expect(Reflect.getMetadata('roles', MonitoringSettingsController)).toEqual([UserRole.ADMIN]);
  });
});
