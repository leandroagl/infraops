import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { OdooService } from '../../integrations/odoo/odoo.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { PrtgProbesService } from '../../prtg/prtg-probes.service';
import { TicketActor, TicketLogService } from '../../ticket-log/ticket-log.service';
import type { MonitoringItemDto } from '../dto/monitoring-item.dto';
import type { MonitoringTicket } from '../entities/monitoring-ticket.entity';
import type { MonitoringItemFirstSeen } from '../entities/monitoring-item-first-seen.entity';
import { MonitoringFirstSeenService } from '../monitoring-first-seen.service';
import { MonitoringSettingsService } from '../monitoring-settings.service';
import { EffectiveMonitoringRules } from '../monitoring-signal-rules.service';
import { MONITORING_TICKET_DEFAULTS } from '../monitoring-ticket-defaults';
import { buildTicketTexts } from '../monitoring-ticket-texts';
import { MonitoringTicketsService } from '../monitoring-tickets.service';
import {
  findCover, firstSeenKey, groupItemId, groupLabel, isEligible, isGroupRow, itemDetalle, joinNote, labelFor,
  PRTG_DEFAULT_GROUP_THRESHOLD, PRTG_GROUP_SIGNAL, PRTG_GROUP_WINDOW_MS, PrtgItem,
} from './prtg-ticketing.rules';

const GROUP_TICKET_DEFAULTS = { title: 'Múltiples alertas en {cliente}', description: '{detalle}' };

interface Route {
  teamId: number;
  tagIds: number[];
}

/** Estado de una corrida: notas a postear por ticket e ítems ticketeados en esta corrida. */
interface Run {
  route: Route;
  now: Date;
  notes: Map<number, string[]>;
  ticketedNow: Set<string>;
}

/**
 * Aperturas de tickets PRTG: filtro de picos, protección de backlog, cobertura por tickets existentes
 * (padre/hijo) y agrupación por cliente. Nunca cierra tickets.
 */
@Injectable()
export class PrtgTicketingService {
  private readonly logger = new Logger(PrtgTicketingService.name);

  constructor(
    private readonly firstSeen: MonitoringFirstSeenService,
    private readonly tickets: MonitoringTicketsService,
    private readonly probes: PrtgProbesService,
    private readonly settings: MonitoringSettingsService,
    private readonly integrationConfig: IntegrationConfigService,
    private readonly odoo: OdooService,
    private readonly ticketLog: TicketLogService,
  ) {}

  async openTickets(items: MonitoringItemDto[], rules: EffectiveMonitoringRules, now: Date): Promise<void> {
    const firstSeen = await this.firstSeen.sync('PRTG', items.map(firstSeenKey), now);
    const route = await this.resolveRoute();
    if (!route) return;

    const [probes, openRows] = await Promise.all([this.probes.clientByProbe(), this.tickets.findOpenByPrefix('PRTG:')]);
    const openItemIds = new Set(openRows.map((r) => r.itemId));
    const eligible = items.filter((i): i is PrtgItem => isEligible(i, { rules, firstSeen, probes, openItemIds, now }));
    const run: Run = { route, now, notes: new Map(), ticketedNow: new Set() };

    const uncovered: PrtgItem[] = [];
    for (const item of eligible) {
      const cover = findCover(item, openRows, now);
      if (!cover) uncovered.push(item);
      else await this.cover(item, cover.row.odooTicketId, cover.note, run);
    }

    for (const [clientId, clientItems] of groupByClient(uncovered)) {
      await this.openForClient(clientId, clientItems, items, firstSeen, openRows, rules, run);
    }

    await this.postNotes(run.notes);
  }

  /** Apertura manual desde el drawer: mismas validaciones que las otras fuentes, sin elegibilidad ni agrupación. */
  async openManual(
    item: MonitoringItemDto, rules: EffectiveMonitoringRules, userId: string, now: Date = new Date(),
  ): Promise<{ odooTicketId: number }> {
    if (!item.clientId || item.detail.kind !== 'PRTG') {
      throw new BadRequestException('El cliente no está vinculado en InfraOps');
    }
    if (item.severity !== 'CRIT' && item.severity !== 'WARN') {
      throw new BadRequestException('Solo se abren tickets de ítems activos');
    }
    if (item.odooTicketId != null || (await this.tickets.findOpen(item.id))) {
      throw new ConflictException('Este ítem ya tiene un ticket de Odoo');
    }
    const route = await this.resolveRoute();
    if (!route) throw new BadRequestException('No hay equipo de Odoo configurado para PRTG');

    const prtgItem = item as PrtgItem;
    const odooTicketId = await this.createIndividual(prtgItem, rules, route, { trigger: 'MANUAL', userId }, now);
    await this.firstSeen.markTicketed(firstSeenKey(item), now);
    return { odooTicketId };
  }

  private async resolveRoute(): Promise<Route | null> {
    const settings = await this.settings.get('PRTG');
    const teamId = settings.helpdeskTeamId ?? (await this.integrationConfig.getOdoo()).supportHelpdeskTeamId;
    return teamId ? { teamId, tagIds: settings.tagIds } : null;
  }

  /** Grupo vigente del cliente → se suman; si no, más de N alertas en 3 min → ticket agrupado; si no, uno por ítem. */
  private async openForClient(
    clientId: string, clientItems: PrtgItem[], allItems: MonitoringItemDto[],
    firstSeen: Map<string, MonitoringItemFirstSeen>, openRows: MonitoringTicket[],
    rules: EffectiveMonitoringRules, run: Run,
  ): Promise<void> {
    const group = openRows.find(
      (r) => isGroupRow(r, clientId) && run.now.getTime() - r.createdAt.getTime() < PRTG_GROUP_WINDOW_MS,
    );
    if (group) {
      for (const item of clientItems) await this.cover(item, group.odooTicketId, joinNote(item), run);
      return;
    }

    if (this.shouldGroup(clientId, clientItems, allItems, firstSeen, rules, run)) {
      await this.openGroup(clientId, clientItems, rules, run);
      return;
    }

    for (const item of clientItems) {
      try {
        await this.createIndividual(item, rules, run.route, { trigger: 'AUTO' }, run.now);
        await this.markTicketed(item, run);
      } catch (err) {
        this.logError(`No se pudo abrir el ticket PRTG de ${item.id}`, err);
      }
    }
  }

  /**
   * Cuenta alertas del cliente dentro de la ventana (las elegibles de ahora + las ya ticketeadas). La ventana corre
   * desde que cada alerta pasa su filtro de picos: si no, con picos 3 y ventana 3 ninguna elegible entraría nunca.
   */
  private shouldGroup(
    clientId: string, clientItems: PrtgItem[], allItems: MonitoringItemDto[],
    firstSeen: Map<string, MonitoringItemFirstSeen>, rules: EffectiveMonitoringRules, run: Run,
  ): boolean {
    const signal = rules.resolve(PRTG_GROUP_SIGNAL, clientId);
    // Tope anti-inundación: depende solo de que la señal esté habilitada. Su ticket automático no aplica:
    // cada ítem agrupado ya pasó el chequeo de su propia señal.
    if (!signal.enabled) return false;

    const pending = new Set(clientItems.map(firstSeenKey));
    const inWindow = (i: MonitoringItemDto): boolean => {
      const fs = firstSeen.get(firstSeenKey(i));
      if (!fs) return false;
      const spikeMs = (rules.resolve(i.signalKey, clientId).threshold ?? 0) * 60_000;
      return run.now.getTime() - fs.firstSeenAt.getTime() <= spikeMs + PRTG_GROUP_WINDOW_MS;
    };
    const count = allItems.filter((i) => {
      if (i.clientId !== clientId) return false;
      const key = firstSeenKey(i);
      if (!inWindow(i)) return false;
      return pending.has(key) || run.ticketedNow.has(key) || firstSeen.get(key)?.autoTicketedAt != null;
    }).length;
    return count > (signal.threshold ?? PRTG_DEFAULT_GROUP_THRESHOLD);
  }

  private async openGroup(clientId: string, items: PrtgItem[], rules: EffectiveMonitoringRules, run: Run): Promise<void> {
    const detalle = items.map((i) => `${i.title} — ${i.detail.message}`).join('\n');
    const { title, description } = buildTicketTexts(
      rules.rule(PRTG_GROUP_SIGNAL), GROUP_TICKET_DEFAULTS,
      { cliente: items[0].clientName, 'señal': 'Múltiples alertas', detalle },
    );
    const groupId = groupItemId(clientId, run.now);
    try {
      const odooTicketId = await this.odoo.createDeviationTicket(
        clientId, run.route.teamId, run.route.tagIds, title, description,
      );
      this.recordTicket(groupId, clientId, odooTicketId, title, { trigger: 'AUTO' });
      await this.tickets.saveCovering(groupId, clientId, odooTicketId, groupLabel(items));
      for (const item of items) {
        await this.tickets.saveCovering(item.id, clientId, odooTicketId, labelFor(item));
        await this.markTicketed(item, run);
      }
    } catch (err) {
      this.logError(`No se pudo abrir el ticket agrupado PRTG de ${clientId}`, err);
    }
  }

  private async createIndividual(
    item: PrtgItem, rules: EffectiveMonitoringRules, route: Route, actor: TicketActor, now: Date,
  ): Promise<number> {
    const { title, description } = buildTicketTexts(
      rules.rule(item.signalKey), MONITORING_TICKET_DEFAULTS.PRTG,
      { cliente: item.clientName, 'señal': item.title, detalle: itemDetalle(item) },
    );
    const odooTicketId = await this.odoo.createDeviationTicket(item.clientId, route.teamId, route.tagIds, title, description);
    this.recordTicket(item.id, item.clientId, odooTicketId, title, actor);
    try {
      await this.tickets.saveCovering(item.id, item.clientId, odooTicketId, labelFor(item));
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        this.logger.warn(`Doble apertura de ${item.id}: el ticket Odoo ${odooTicketId} pudo quedar duplicado, revisar en Odoo`);
        throw new ConflictException('Este ítem ya tiene un ticket de Odoo');
      }
      // El ticket ya existe en Odoo: se marca igual para que la próxima corrida no abra otro.
      this.logError(`Ticket Odoo ${odooTicketId} abierto para ${item.id} pero no se pudo guardar la fila`, err);
      try {
        await this.firstSeen.markTicketed(firstSeenKey(item), now);
      } catch (markErr) {
        this.logError(`No se pudo marcar ${item.id} como ticketeado (ticket Odoo ${odooTicketId})`, markErr);
      }
      throw err;
    }
    return odooTicketId;
  }

  /** Vincula el ítem a un ticket existente (sin abrir otro) y encola la nota para ese ticket. */
  private async cover(item: PrtgItem, odooTicketId: number, note: string, run: Run): Promise<void> {
    try {
      await this.tickets.saveCovering(item.id, item.clientId, odooTicketId, labelFor(item));
      await this.markTicketed(item, run);
      run.notes.set(odooTicketId, [...(run.notes.get(odooTicketId) ?? []), note]);
    } catch (err) {
      this.logError(`No se pudo vincular ${item.id} al ticket ${odooTicketId}`, err);
    }
  }

  private async markTicketed(item: PrtgItem, run: Run): Promise<void> {
    const key = firstSeenKey(item);
    await this.firstSeen.markTicketed(key, run.now);
    run.ticketedNow.add(key);
  }

  /** Una sola nota por ticket por corrida; una nota fallida no corta la corrida. */
  private async postNotes(notes: Map<number, string[]>): Promise<void> {
    for (const [odooTicketId, lines] of notes) {
      try {
        await this.odoo.postSystemNote(odooTicketId, lines.join('\n'));
      } catch (err) {
        this.logError(`No se pudo agregar la nota al ticket ${odooTicketId}`, err);
      }
    }
  }

  private recordTicket(sourceRef: string, clientId: string, odooTicketId: number, title: string, actor: TicketActor): void {
    this.ticketLog.record({
      odooTicketId,
      source: 'PRTG',
      trigger: actor.trigger,
      userId: actor.trigger === 'MANUAL' ? actor.userId : null,
      clientId,
      title,
      sourceRef,
    });
  }

  private logError(message: string, err: unknown): void {
    this.logger.error(`${message}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function groupByClient(items: PrtgItem[]): Map<string, PrtgItem[]> {
  const byClient = new Map<string, PrtgItem[]>();
  for (const item of items) byClient.set(item.clientId, [...(byClient.get(item.clientId) ?? []), item]);
  return byClient;
}
