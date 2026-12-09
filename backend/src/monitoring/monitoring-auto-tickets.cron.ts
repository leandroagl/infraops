import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { MonitoringService } from './monitoring.service';
import { MonitoringFirstSeenService } from './monitoring-first-seen.service';
import type { MonitoringSource } from './dto/monitoring-item.dto';

/** Abre tickets automáticos por señal solo para ítems nuevos (first-seen posterior a autoTicketSince). */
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

  private async run(source: MonitoringSource): Promise<void> {
    let read: Awaited<ReturnType<MonitoringService['readActiveItems']>>;
    try {
      read = await this.monitoring.readActiveItems(source);
    } catch (err) {
      // Sin lectura no se sincroniza: borrar first-seen por una caída reabriría tickets al volver.
      this.logger.error(`Tickets automáticos ${source}: no se pudo leer la fuente — ${(err as Error).message}`);
      return;
    }

    const { items, rules, unreadableClientIds } = read;
    const now = new Date();
    const active = items.filter((i) => i.severity === 'CRIT' || i.severity === 'WARN');
    // Clientes ilegibles en esta corrida: se conservan sus filas para no perder la protección de backlog.
    const keepPrefixes = unreadableClientIds.map((id) => `BACKUP:${id}:`);
    const seen = await this.firstSeen.sync(source, active.map((i) => i.id), now, keepPrefixes);

    let opened = 0;
    for (const item of active) {
      const fs = seen.get(item.id);
      const rule = rules.rule(item.signalKey);
      const eligible = item.odooTicketId == null
        && !!fs && fs.autoTicketedAt === null
        && rule.autoTicket
        && (rule.autoTicketSince === null
          || (fs.windowStartAt !== null && fs.windowStartAt >= rule.autoTicketSince));
      if (!eligible) continue;
      try {
        await this.monitoring.openTicketForItem(item, rules);
        await this.firstSeen.markTicketed(item.id, now);
        opened++;
      } catch (err) {
        this.logger.error(`Ticket automático ${item.id} FAIL — ${(err as Error).message}`);
      }
    }
    this.logger.log(`Tickets automáticos ${source}: ${opened} abiertos de ${active.length} activos`);
  }
}
