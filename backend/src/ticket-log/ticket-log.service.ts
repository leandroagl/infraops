import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { OdooTicketLog, TicketLogSource, TicketLogTrigger } from './odoo-ticket-log.entity';

/** Quién abre un ticket: una persona desde la UI o un cron. */
export type TicketActor = { trigger: 'MANUAL'; userId: string } | { trigger: 'AUTO' };

export interface TicketLogEntry {
  odooTicketId: number;
  source: TicketLogSource;
  trigger: TicketLogTrigger;
  /** Quien lo abrió; vacío en los automáticos (cron). */
  userId?: string | null;
  clientId: string;
  title?: string | null;
  sourceRef?: string | null;
}

@Injectable()
export class TicketLogService {
  private readonly logger = new Logger(TicketLogService.name);

  constructor(
    @InjectRepository(OdooTicketLog)
    private readonly repo: Repository<OdooTicketLog>,
  ) {}

  /**
   * Registra un ticket ya creado en Odoo sin bloquear al caller: un error de DB nunca rompe
   * la apertura (el ticket ya existe); queda en el log del servidor con su número.
   */
  record(entry: TicketLogEntry): void {
    this.repo
      .insert({
        odooTicketId: entry.odooTicketId,
        source: entry.source,
        trigger: entry.trigger,
        userId: entry.userId ?? null,
        clientId: entry.clientId,
        title: entry.title ?? null,
        sourceRef: entry.sourceRef ?? null,
      } as QueryDeepPartialEntity<OdooTicketLog>)
      .catch((err: unknown) => {
        this.logger.error(
          `No se pudo registrar el ticket Odoo ${entry.odooTicketId} (${entry.source}): ${err instanceof Error ? err.message : String(err)}`,
        );
      });
  }
}
