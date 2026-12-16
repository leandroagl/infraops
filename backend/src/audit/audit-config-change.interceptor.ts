import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import type { JwtPayload } from '../auth/auth.types';
import { AuditAction, AuditResult } from './audit-action.enum';
import { AuditService } from './audit.service';
import { getClientIp } from './client-ip';

/**
 * Audita cada PATCH exitoso de un controller de configuración. La integración sale del último
 * segmento de la ruta (/integration-config/odoo → odoo). Nunca registra el body (credenciales).
 */
@Injectable()
export class AuditConfigChangeInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    if (req.method !== 'PATCH') return next.handle();

    return next.handle().pipe(
      tap(() => {
        const path = (req.route as { path?: string } | undefined)?.path ?? '';
        this.audit.log({
          userId: req.user?.sub ?? null,
          email: req.user?.email ?? null,
          action: AuditAction.INTEGRATION_CONFIG_UPDATED,
          result: AuditResult.OK,
          ip: getClientIp(req),
          detail: { integration: path.split('/').filter(Boolean).pop() ?? '' },
        });
      }),
    );
  }
}
