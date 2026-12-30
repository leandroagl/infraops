import { getDataSourceToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { AuditAction, AuditResult } from './audit-action.enum';
import { AuditQueryService, buildAuditWhere } from './audit-query.service';

describe('buildAuditWhere', () => {
  it('sin filtros → WHERE vacío', () => {
    expect(buildAuditWhere({})).toEqual({ sql: '', params: [] });
  });

  it('arma WHERE parametrizado sin interpolar valores', () => {
    const { sql, params } = buildAuditWhere({
      userId: 'u-1',
      action: AuditAction.LOGIN,
      result: AuditResult.OK,
      from: '2026-12-01',
      to: '2026-12-16',
    });

    expect(sql).toBe(
      'WHERE al.user_id = $1 AND al.action = $2 AND al.result = $3 AND al.created_at >= $4 AND al.created_at < ($5::date + 1)',
    );
    expect(params).toEqual(['u-1', 'LOGIN', 'OK', '2026-12-01', '2026-12-16']);
    expect(sql).not.toContain('u-1');
  });
});

describe('AuditQueryService', () => {
  let service: AuditQueryService;
  let ds: { query: jest.Mock };

  beforeEach(async () => {
    ds = { query: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [AuditQueryService, { provide: getDataSourceToken(), useValue: ds }],
    }).compile();
    service = module.get(AuditQueryService);
  });

  describe('list', () => {
    beforeEach(() => {
      ds.query
        .mockResolvedValueOnce([{ total: 3, logins_ok: 1, logins_failed: 2, active_users: 1 }])
        .mockResolvedValueOnce([
          {
            id: 'a1',
            created_at: new Date('2026-12-16T12:00:00Z'),
            action: 'LOGIN',
            result: 'OK',
            email: 'lea@ondra.com',
            user_id: 'u-1',
            user_name: 'Lea',
            ip: '10.0.0.5',
            detail: null,
          },
        ]);
    });

    it('devuelve items, total y resumen con el mismo WHERE', async () => {
      const res = await service.list({ action: AuditAction.LOGIN, page: 1, limit: 50 });

      expect(res.total).toBe(3);
      expect(res.summary).toEqual({ total: 3, loginsOk: 1, loginsFailed: 2, activeUsers: 1 });
      expect(res.items).toEqual([
        {
          id: 'a1',
          createdAt: '2026-12-16T12:00:00.000Z',
          action: 'LOGIN',
          result: 'OK',
          email: 'lea@ondra.com',
          userId: 'u-1',
          userName: 'Lea',
          ip: '10.0.0.5',
          detail: null,
        },
      ]);
      expect(ds.query.mock.calls[0][0]).toContain('WHERE al.action = $1');
      expect(ds.query.mock.calls[1][0]).toContain('WHERE al.action = $1');
    });

    it('pagina con offset (page-1)*limit y ordena por fecha desc', async () => {
      await service.list({ page: 3, limit: 20 });

      const [sql, params] = ds.query.mock.calls[1];
      expect(sql).toContain('ORDER BY al.created_at DESC');
      expect(sql).toContain('LIMIT $1 OFFSET $2');
      expect(params).toEqual([20, 40]);
    });
  });

  it('suspiciousIps: ≥3 LOGIN_FAILED por IP en 10 minutos', async () => {
    ds.query.mockResolvedValue([{ ip: '1.2.3.4', attempts: 5, last: new Date('2026-12-16T12:00:00Z') }]);

    const res = await service.suspiciousIps();

    const sql = ds.query.mock.calls[0][0] as string;
    expect(sql).toContain("action = 'LOGIN_FAILED'");
    expect(sql).toContain("INTERVAL '10 minutes'");
    expect(sql).toContain('HAVING COUNT(*) >= 3');
    expect(res).toEqual([{ ip: '1.2.3.4', attempts: 5, last: '2026-12-16T12:00:00.000Z' }]);
  });

  it('exportCsv limita a 10 000 filas', async () => {
    ds.query.mockResolvedValue([]);

    const csv = await service.exportCsv({});

    expect(ds.query.mock.calls[0][0]).toContain('LIMIT 10000');
    expect(csv.split('\n')[0]).toBe('fecha,accion,resultado,email,usuario,ip');
  });

  it('purge borra lo anterior a la fecha y devuelve cuántos', async () => {
    ds.query.mockResolvedValue([[], 42]);

    const deleted = await service.purge('2026-11-01');

    expect(ds.query).toHaveBeenCalledWith('DELETE FROM audit_logs WHERE created_at < $1', ['2026-11-01']);
    expect(deleted).toBe(42);
  });
});
