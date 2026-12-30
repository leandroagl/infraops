import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';
import { AuditAction, AuditResult } from './audit-action.enum';
import { AuditConfigChangeInterceptor } from './audit-config-change.interceptor';
import { AuditService } from './audit.service';

describe('AuditConfigChangeInterceptor', () => {
  let audit: { log: jest.Mock };
  let interceptor: AuditConfigChangeInterceptor;

  const ctx = (method: string, path: string): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          method,
          route: { path },
          ip: '10.0.0.5',
          socket: {},
          user: { sub: 'admin-id', email: 'admin@ondra.com' },
          body: { apiKey: 'secreto' },
        }),
      }),
    }) as unknown as ExecutionContext;

  const handler = (value: unknown = { ok: true }): CallHandler => ({ handle: () => of(value) });

  beforeEach(() => {
    audit = { log: jest.fn() };
    interceptor = new AuditConfigChangeInterceptor(audit as unknown as AuditService);
  });

  it('PATCH exitoso → INTEGRATION_CONFIG_UPDATED con la integración (último segmento) y sin el body', async () => {
    await lastValueFrom(interceptor.intercept(ctx('PATCH', '/integration-config/odoo'), handler()));

    expect(audit.log).toHaveBeenCalledWith({
      userId: 'admin-id',
      email: 'admin@ondra.com',
      action: AuditAction.INTEGRATION_CONFIG_UPDATED,
      result: AuditResult.OK,
      ip: '10.0.0.5',
      detail: { integration: 'odoo' },
    });
  });

  it('devuelve la respuesta del handler sin tocarla', async () => {
    const res = await lastValueFrom(
      interceptor.intercept(ctx('PATCH', '/integration-config/vmware'), handler({ url: 'x' })),
    );
    expect(res).toEqual({ url: 'x' });
  });

  it('GET y POST (test de conexión) no auditan', async () => {
    await lastValueFrom(interceptor.intercept(ctx('GET', '/integration-config/odoo'), handler()));
    await lastValueFrom(interceptor.intercept(ctx('POST', '/integration-config/odoo/test'), handler()));

    expect(audit.log).not.toHaveBeenCalled();
  });

  it('PATCH que falla no audita', async () => {
    const failing: CallHandler = { handle: () => throwError(() => new Error('x')) };

    await expect(
      lastValueFrom(interceptor.intercept(ctx('PATCH', '/integration-config/odoo'), failing)),
    ).rejects.toThrow('x');

    expect(audit.log).not.toHaveBeenCalled();
  });
});
