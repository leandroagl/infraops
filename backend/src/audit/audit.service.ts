import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { AuditAction, AuditResult } from './audit-action.enum';
import { AuditLog } from './audit-log.entity';

export interface AuditEntry {
  userId?: string | null;
  email?: string | null;
  action: AuditAction;
  result: AuditResult;
  ip: string;
  detail?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly repo: Repository<AuditLog>,
  ) {}

  /**
   * Registra un evento sin bloquear al caller: no se espera y un error de DB nunca rompe
   * el login o el ABM que lo disparó (queda en el log del servidor).
   */
  log(entry: AuditEntry): void {
    this.repo
      .insert({
        userId: entry.userId ?? null,
        email: entry.email ?? null,
        action: entry.action,
        result: entry.result,
        ip: entry.ip,
        detail: entry.detail ?? null,
      } as QueryDeepPartialEntity<AuditLog>)
      .catch((err: unknown) => {
        this.logger.error(
          `No se pudo registrar auditoría ${entry.action}: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
  }
}
