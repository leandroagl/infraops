import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuditService } from '../audit/audit.service';
import { UserRole } from '../users/user-role.enum';
import { SlaDigestController } from './sla-digest.controller';
import { SlaDigestSettingsService } from './sla-digest-settings.service';
import { SlaDigestService } from './sla-digest.service';

const CFG = { enabled: true, sendTime: '09:00', weekdays: [1, 2, 3, 4, 5], teamIds: [1], lastSentOn: null };

describe('SlaDigestController', () => {
  let controller: SlaDigestController;
  let settings: { get: jest.Mock; update: jest.Mock };
  let digest: { sendDigests: jest.Mock };
  const originalEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    settings = { get: jest.fn().mockResolvedValue(CFG), update: jest.fn().mockResolvedValue(CFG) };
    digest = { sendDigests: jest.fn().mockResolvedValue({ sent: 2, failed: 0, mailed: 1 }) };
    const module = await Test.createTestingModule({
      controllers: [SlaDigestController],
      providers: [
        { provide: SlaDigestSettingsService, useValue: settings },
        { provide: SlaDigestService, useValue: digest },
        { provide: AuditService, useValue: { log: jest.fn() } },
      ],
    }).compile();
    controller = module.get(SlaDigestController);
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv;
  });

  it('solo ADMIN', () => {
    expect(Reflect.getMetadata('roles', SlaDigestController)).toEqual([UserRole.ADMIN]);
  });

  it('sendNowAvailable solo en development', async () => {
    process.env.NODE_ENV = 'development';
    expect((await controller.getConfig()).sendNowAvailable).toBe(true);
    process.env.NODE_ENV = 'production';
    expect((await controller.getConfig()).sendNowAvailable).toBe(false);
    delete process.env.NODE_ENV;
    expect((await controller.getConfig()).sendNowAvailable).toBe(false);
  });

  it('patch delega en el servicio y devuelve la config', async () => {
    process.env.NODE_ENV = 'production';
    const res = await controller.patchConfig({ sendTime: '10:00' });
    expect(settings.update).toHaveBeenCalledWith({ sendTime: '10:00' });
    expect(res).toEqual({ ...CFG, sendNowAvailable: false });
  });

  it('send-now rechazado en producción', async () => {
    process.env.NODE_ENV = 'production';
    await expect(controller.sendNow()).rejects.toThrow(ForbiddenException);
    expect(digest.sendDigests).not.toHaveBeenCalled();
  });

  it('send-now rechazado sin NODE_ENV', async () => {
    delete process.env.NODE_ENV;
    await expect(controller.sendNow()).rejects.toThrow(ForbiddenException);
  });

  it('send-now en development envía y devuelve los conteos', async () => {
    process.env.NODE_ENV = 'development';
    await expect(controller.sendNow()).resolves.toEqual({ sent: 2, failed: 0, mailed: 1 });
  });
});
