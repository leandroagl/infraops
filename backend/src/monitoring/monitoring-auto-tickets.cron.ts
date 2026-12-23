import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ActiveItemsRead, MonitoringService } from './monitoring.service';
import { MonitoringFirstSeenService } from './monitoring-first-seen.service';
import type { MonitoringItemDto, MonitoringSource, NetworkItemDetail } from './dto/monitoring-item.dto';
import type { MonitoringItemFirstSeen } from './entities/monitoring-item-first-seen.entity';
import { MONITORING_AUTO_TICKET_SCHEDULES as SCHEDULES, MONITORING_CRON_TIME_ZONE } from './monitoring-schedules';
import { NetworkTicketingService } from './network/network-ticketing.service';
import { NETWORK_JOIN_WINDOW_MS } from './network/network-ticketing.rules';
import { UnifiTicketLifecycleService } from '../unifi/unifi-ticket-lifecycle.service';

const isActive = (i: MonitoringItemDto): boolean => i.severity === 'CRIT' || i.severity === 'WARN';

/**
 * Abre tickets automáticos solo para ítems nuevos (first-seen posterior a autoTicketSince).
 * Backups y Red deciden por señal; Vencimientos por tipo (ver MonitoringService.readActiveItems).
 * Red agrupa por cliente (NetworkTicketingService), exige dos corridas seguidas en curso y sigue el ciclo de vida
 * del ticket (cerrado / recuperado) en cada corrida.
 */
@Injectable()
export class MonitoringAutoTicketsCron {
  private readonly logger = new Logger(MonitoringAutoTicketsCron.name);
  private networkRunning = false;

  constructor(
    private readonly monitoring: MonitoringService,
    private readonly firstSeen: MonitoringFirstSeenService,
    private readonly networkTicketing: NetworkTicketingService,
    private readonly lifecycle: UnifiTicketLifecycleService,
  ) {}

  @Cron(SCHEDULES.BACKUP.cron, { timeZone: MONITORING_CRON_TIME_ZONE })
  async runBackups(): Promise<void> {
    await this.run('BACKUP');
  }

  /** Si la corrida anterior sigue en vuelo (UniFi lento), esta sale sin hacer nada. */
  @Cron(SCHEDULES.NETWORK.cron, { timeZone: MONITORING_CRON_TIME_ZONE })
  async runNetwork(): Promise<void> {
    if (this.networkRunning) return;
    this.networkRunning = true;
    try {
      await this.runNetworkTickets(new Date());
    } finally {
      this.networkRunning = false;
    }
  }

  @Cron(SCHEDULES.EXPIRATION.cron, { timeZone: MONITORING_CRON_TIME_ZONE })
  async runExpirations(): Promise<void> {
    await this.run('EXPIRATION');
  }

  private async read(source: MonitoringSource): Promise<ActiveItemsRead | null> {
    try {
      return await this.monitoring.readActiveItems(source);
    } catch (err) {
      // Sin lectura no se sincroniza: borrar first-seen por una caída reabriría tickets al volver.
      this.logger.error(`Tickets automáticos ${source}: no se pudo leer la fuente — ${(err as Error).message}`);
      return null;
    }
  }

  /** Base común: sin ticket, sin auto-ticket previo, señal con ticket automático y entró después de activarla. */
  private isEligible(item: MonitoringItemDto, fs: MonitoringItemFirstSeen | undefined, read: ActiveItemsRead): boolean {
    const rule = read.ticketRuleFor(item);
    return item.odooTicketId == null
      && !!fs && fs.autoTicketedAt === null
      && rule.autoTicket
      && (rule.autoTicketSince === null
        || (fs.windowStartAt !== null && fs.windowStartAt >= rule.autoTicketSince));
  }

  private async run(source: MonitoringSource): Promise<void> {
    const read = await this.read(source);
    if (!read) return;

    const now = new Date();
    const active = read.items.filter(isActive);
    // Clientes ilegibles en esta corrida: se conservan sus filas para no perder la protección de backlog.
    // Vencimientos: la lectura de InfraDoc es todo o nada (si falla, no se llega acá), siempre [].
    const keepPrefixes = read.unreadableClientIds.map((id) => `BACKUP:${id}:`);
    const seen = await this.firstSeen.sync(source, active.map((i) => i.id), now, keepPrefixes);

    let opened = 0;
    for (const item of active) {
      if (!this.isEligible(item, seen.get(item.id), read)) continue;
      try {
        await this.monitoring.openTicketForItem(item, read.rules, undefined, { trigger: 'AUTO' });
        await this.firstSeen.markTicketed(item.id, now);
        opened++;
      } catch (err) {
        this.logger.error(`Ticket automático ${item.id} FAIL — ${(err as Error).message}`);
      }
    }
    this.logger.log(`Tickets automáticos ${source}: ${opened} abiertos de ${active.length} activos`);
  }

  private async runNetworkTickets(now: Date): Promise<void> {
    const read = await this.read('NETWORK');
    if (!read) return;

    const active = read.items.filter(isActive);
    // Hosts ilegibles: sus alertas faltan pero no se recuperaron (no borrar first-seen ni escribir "Recuperado").
    const hosts = read.unreadableNetworkHosts ?? [];
    const seen = await this.firstSeen.sync('NETWORK', active.map((i) => i.id), now, hosts.map((h) => `NETWORK:${h}:`));
    const ongoing = (i: MonitoringItemDto): boolean => (i.detail as NetworkItemDetail).ongoing;

    // Antes de tiquetear: "se suma" nunca debe apuntar a un ticket que se acaba de cerrar en Odoo.
    try {
      await this.lifecycle.sync(
        active.map((i) => ({ alertId: i.id.slice('NETWORK:'.length), ongoing: ongoing(i), title: i.title })), now, hosts,
      );
    } catch (err) {
      this.logger.error(`Ciclo de vida de tickets de Red FAIL — ${(err as Error).message}`);
    }

    // Un ticket cerrado en Odoo con la alerta activa no se reabre solo (aunque lo hayan abierto a mano).
    const eligible = active.filter((i) => (i.detail as NetworkItemDetail).closedTicketId == null
      && this.isEligible(i, seen.get(i.id), read));
    // Anti-reinicio: en curso y ya vista en una corrida anterior.
    const toOpen = eligible.filter((i) => ongoing(i) && seen.get(i.id)!.firstSeenAt < now);
    // WAN ya recuperada: solo se suma a un ticket en ventana, y solo si terminó dentro de esa misma ventana.
    const toJoinOnly = eligible.filter((i) => !ongoing(i)
      && i.since !== null && now.getTime() - Date.parse(i.since) < NETWORK_JOIN_WINDOW_MS);

    let done: string[] = [];
    try {
      done = await this.networkTicketing.runAuto(toOpen, toJoinOnly, read.rules, now);
    } catch (err) {
      this.logger.error(`Tickets automáticos NETWORK FAIL — ${(err as Error).message}`);
    }
    for (const id of done) await this.firstSeen.markTicketed(id, now);
    this.logger.log(`Tickets automáticos NETWORK: ${done.length} alertas tiqueteadas de ${active.length} activas`);
  }
}
