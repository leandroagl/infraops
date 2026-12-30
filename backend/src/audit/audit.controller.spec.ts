import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Request, Response } from 'express';
import { UserRole } from '../users/user-role.enum';
import { AuditAction, AuditResult } from './audit-action.enum';
import { AuditQueryService } from './audit-query.service';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

describe('AuditController', () => {
  let controller: AuditController;
  let query: { list: jest.Mock; suspiciousIps: jest.Mock; exportCsv: jest.Mock; purge: jest.Mock };
  let audit: { log: jest.Mock };
  const req = { ip: '10.0.0.5', socket: {} } as unknown as Request;
  const admin = { sub: 'admin-id', email: 'admin@ondra.com', role: UserRole.ADMIN, mustChangePassword: false };

  beforeEach(async () => {
    query = { list: jest.fn(), suspiciousIps: jest.fn(), exportCsv: jest.fn(), purge: jest.fn() };
    audit = { log: jest.fn() };
    const module = await Test.createTestingModule({
      controllers: [AuditController],
      providers: [
        { provide: AuditQueryService, useValue: query },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    controller = module.get(AuditController);
  });

  it('todo el controller requiere ADMIN', () => {
    expect(Reflect.getMetadata('roles', AuditController)).toEqual([UserRole.ADMIN]);
  });

  it('list delega en el servicio', async () => {
    query.list.mockResolvedValue({ items: [], total: 0 });

    await controller.list({ page: 1, limit: 50 });

    expect(query.list).toHaveBeenCalledWith({ page: 1, limit: 50 });
  });

  it('export.csv responde con content-type y nombre de archivo con fecha', async () => {
    query.exportCsv.mockResolvedValue('fecha\n');
    const res = { setHeader: jest.fn(), send: jest.fn() } as unknown as Response;
    jest.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z') });

    await controller.exportCsv({}, res);

    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      'attachment; filename="auditoria-2026-12-16.csv"',
    );
    expect(res.send).toHaveBeenCalledWith('fecha\n');
    jest.useRealTimers();
  });

  it('purge sin before → 400', async () => {
    await expect(controller.purge(undefined, admin, req)).rejects.toThrow(BadRequestException);
  });

  it('purge con fecha inválida → 400', async () => {
    await expect(controller.purge('ayer', admin, req)).rejects.toThrow(BadRequestException);
  });

  it('purge borra, registra AUDIT_PURGED y devuelve deleted', async () => {
    query.purge.mockResolvedValue(12);

    const res = await controller.purge('2026-11-01', admin, req);

    expect(res).toEqual({ deleted: 12 });
    expect(audit.log).toHaveBeenCalledWith({
      userId: 'admin-id',
      email: 'admin@ondra.com',
      action: AuditAction.AUDIT_PURGED,
      result: AuditResult.OK,
      ip: '10.0.0.5',
      detail: { before: '2026-11-01', deleted: 12 },
    });
  });
});
