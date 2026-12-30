import { BadRequestException } from '@nestjs/common';
import { MonitoringSignalRulesController } from './monitoring-signal-rules.controller';
import { UserRole } from '../users/user-role.enum';

describe('MonitoringSignalRulesController', () => {
  const svc = {
    getCatalog: jest.fn().mockResolvedValue([]),
    upsertRule: jest.fn().mockResolvedValue({}),
    createOverride: jest.fn().mockResolvedValue({}),
    updateOverride: jest.fn().mockResolvedValue({}),
    removeOverride: jest.fn().mockResolvedValue(undefined),
  };
  const controller = new MonitoringSignalRulesController(svc as never);

  beforeEach(() => jest.clearAllMocks());

  it('getCatalog maps source case-insensitively', async () => {
    await controller.getCatalog('backup');
    await controller.getCatalog('Network');
    expect(svc.getCatalog).toHaveBeenNthCalledWith(1, 'BACKUP');
    expect(svc.getCatalog).toHaveBeenNthCalledWith(2, 'NETWORK');
  });

  it('getCatalog accepts prtg', async () => {
    await controller.getCatalog('prtg');
    expect(svc.getCatalog).toHaveBeenCalledWith('PRTG');
  });

  it('getCatalog expiration or unknown -> 400', () => {
    expect(() => controller.getCatalog('expiration')).toThrow(BadRequestException);
    expect(() => controller.getCatalog('foo')).toThrow(BadRequestException);
    expect(svc.getCatalog).not.toHaveBeenCalled();
  });

  it('upsertRule delegates', async () => {
    await controller.upsertRule('backup.stale', { enabled: true });
    expect(svc.upsertRule).toHaveBeenCalledWith('backup.stale', { enabled: true });
  });

  it('createOverride delegates', async () => {
    const dto = { clientId: 'c1', enabled: false };
    await controller.createOverride('backup.stale', dto);
    expect(svc.createOverride).toHaveBeenCalledWith('backup.stale', dto);
  });

  it('updateOverride delegates', async () => {
    await controller.updateOverride('o1', { enabled: true });
    expect(svc.updateOverride).toHaveBeenCalledWith('o1', { enabled: true });
  });

  it('removeOverride delegates', async () => {
    await controller.removeOverride('o1');
    expect(svc.removeOverride).toHaveBeenCalledWith('o1');
  });

  it('is ADMIN only', () => {
    expect(Reflect.getMetadata('roles', MonitoringSignalRulesController)).toEqual([UserRole.ADMIN]);
  });
});
