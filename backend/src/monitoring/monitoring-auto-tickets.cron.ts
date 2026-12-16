import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ActiveItemsRead, MonitoringService } from './monitoring.service';
import { MonitoringFirstSeenService } from './monitoring-first-seen.service';
import type { MonitoringSource } from './dto/monitoring-item.dto';

/**
 * Abre tickets automáticos solo para ítems nuevos (first-seen posterior a autoTicketSince).
 * Backups y Red deciden por señal; Vencimientos por tipo (ver MonitoringService.readActiveItems).
 */
@Injectable()
export class MonitoringAutoTicketsCron {
  private readonly logger = new Logger(MonitoringAutoTicketsCron.name);

  constructor(
    private readonly monitoring: MonitoringService,
    private readonly firstSeen: MonitoringFirstSeenService,
  ) {}

  @Cron('30 7 * * *')
  async runBackups(): Promise<void> {
    await this.run('BACKUP');
  }

  @Cron('0 8 * * *')
  async runNetwork(): Promise<void> {
    await this.run('NETWORK');
  }

  @Cron('0 8 * * *')
  async runExpirations(): Promise<void> {
    await this.run('EXPIRATION');
  }

  private async run(source: MonitoringSource): Promise<void> {
    let read: ActiveItemsRead;
    try {
      read = await this.monitoring.readActiveItems(source);
    } catch (err) {
      // Sin lectura no se sincroniza: borrar first-seen por una caída reabriría tickets al volver.
      this.logger.error(`Tickets automáticos ${source}: no se pudo leer la fuente — ${(err as Error).message}`);
      return;
    }

    const { items, rules, unreadableClientIds, ticketRuleFor } = read;
    const now = new Date();
    const active = items.filter((i) => i.severity === 'CRIT' || i.severity === 'WARN');
    // Clientes ilegibles en esta corrida: se conservan sus filas para no perder la protección de backlog.
    // Vencimientos: la lectura de InfraDoc es todo o nada (si falla, no se llega acá), siempre [].
    const keepPrefixes = unreadableClientIds.map((id) => `BACKUP:${id}:`);
    const seen = await this.firstSeen.sync(source, active.map((i) => i.id), now, keepPrefixes);

    let opened = 0;
    for (const item of active) {
      const fs = seen.get(item.id);
      const rule = ticketRuleFor(item);
      const eligible = item.odooTicketId == null
        && !!fs && fs.autoTicketedAt === null
        && rule.autoTicket
        && (rule.autoTicketSince === null
          || (fs.windowStartAt !== null && fs.windowStartAt >= rule.autoTicketSince));
      if (!eligible) continue;
      try {
        await this.monitoring.openTicketForItem(item, rules, undefined, { trigger: 'AUTO' });
        await this.firstSeen.markTicketed(item.id, now);
        opened++;
      } catch (err) {
        this.logger.error(`Ticket automático ${item.id} FAIL — ${(err as Error).message}`);
      }
    }
    this.logger.log(`Tickets automáticos ${source}: ${opened} abiertos de ${active.length} activos`);
  }
}
