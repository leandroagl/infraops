import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AuditAction, AuditResult } from './audit-action.enum';
import { AuditLog } from './audit-log.entity';
import { AuditEntry, AuditService } from './audit.service';

const flushPromises = (): Promise<void> => new Promise((r) => setImmediate(r));

describe('AuditService', () => {
  let service: AuditService;
  let repo: { insert: jest.Mock };

  const entry: AuditEntry = {
    userId: 'user-1',
    email: 'lea@ondra.com',
    action: AuditAction.LOGIN,
    result: AuditResult.OK,
    ip: '10.0.0.5',
  };

  beforeEach(async () => {
    repo = { insert: jest.fn().mockResolvedValue({}) };
    const module = await Test.createTestingModule({
      providers: [AuditService, { provide: getRepositoryToken(AuditLog), useValue: repo }],
    }).compile();
    service = module.get(AuditService);
  });

  it('log inserta la entrada con detail null si no viene', async () => {
    service.log(entry);
    await flushPromises();

    expect(repo.insert).toHaveBeenCalledWith({
      userId: 'user-1',
      email: 'lea@ondra.com',
      action: AuditAction.LOGIN,
      result: AuditResult.OK,
      ip: '10.0.0.5',
      detail: null,
    });
  });

  it('log no propaga si el insert falla y lo deja en el log del servidor', async () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    repo.insert.mockRejectedValue(new Error('db down'));

    expect(() => service.log(entry)).not.toThrow();
    await flushPromises();

    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('log devuelve void (no hay que esperarlo)', () => {
    expect(service.log(entry)).toBeUndefined();
  });
});
