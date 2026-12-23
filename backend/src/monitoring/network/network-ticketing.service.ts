import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { UnifiAlertsService } from '../../unifi/unifi-alerts.service';
import type { NetworkTicketAlert } from '../../unifi/dto/unifi-alert-response.dto';
import { MonitoringSettingsService } from '../monitoring-settings.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { OdooService } from '../../integrations/odoo/odoo.service';
import { TicketActor, TicketLogService } from '../../ticket-log/ticket-log.service';
import { EffectiveMonitoringRules } from '../monitoring-signal-rules.service';
import { MONITORING_TICKET_DEFAULTS } from '../monitoring-ticket-defaults';
import { buildTicketTexts } from '../monitoring-ticket-texts';
import { NETWORK_GROUP_SIGNAL } from '../monitoring-signals.registry';
import type { MonitoringItemDto, NetworkItemDetail } from '../dto/monitoring-item.dto';
import { groupTicketDetail, joinNote, NetworkPlan, networkTicketLabel, planClientTickets } from './network-ticketing.rules';

export interface NetworkTicketResult {
  odooTicketId: number;
  itemIds: string[];
  /** true = se sumó a un ticket abierto (no se creó uno nuevo). */
  joined: boolean;
}

const toAlert = (item: MonitoringItemDto): NetworkTicketAlert => ({
  alertId: item.id.slice('NETWORK:'.length),
  siteId: (item.detail as NetworkItemDetail).siteId,
  label: networkTicketLabel(item),
});

/** Tickets de Red por cliente (manual y automático): suma al ticket en ventana, agrupa o abre individual. */
@Injectable()
export class NetworkTicketingService {
  private readonly logger = new Logger(NetworkTicketingService.name);

  constructor(
    private readonly unifiAlerts: UnifiAlertsService,
    private readonly settings: MonitoringSettingsService,
    private readonly integrationConfig: IntegrationConfigService,
    private readonly odoo: OdooService,
    private readonly ticketLog: TicketLogService,
  ) {}

  /** clientItems: alertas activas del cliente sin ticket abierto (incluye item). */
  async openManual(
    item: MonitoringItemDto, clientItems: MonitoringItemDto[], rules: EffectiveMonitoringRules, userId: string,
  ): Promise<NetworkTicketResult> {
    const clientId = item.clientId as string;
    const toOpen = clientItems.some((i) => i.id === item.id) ? clientItems : [item, ...clientItems];
    const plans = await this.plan(clientId, toOpen, [], rules, new Date());
    const mine = plans.find((p) => (p.kind === 'single' ? p.item.id === item.id : p.items.some((i) => i.id === item.id)))
      ?? { kind: 'single', item };
    return this.execute(mine, clientId, rules, { trigger: 'MANUAL', userId });
  }

  /** Devuelve los ids de ítems tiqueteados o sumados. Un cliente que falla no frena a los demás. */
  async runAuto(
    toOpen: MonitoringItemDto[], toJoinOnly: MonitoringItemDto[], rules: EffectiveMonitoringRules, now: Date,
  ): Promise<string[]> {
    const clientIds = [...new Set([...toOpen, ...toJoinOnly].map((i) => i.clientId).filter((c): c is string => !!c))];
    const done: string[] = [];
    for (const clientId of clientIds) {
      try {
        const plans = await this.plan(
          clientId, toOpen.filter((i) => i.clientId === clientId), toJoinOnly.filter((i) => i.clientId === clientId), rules, now,
        );
        for (const p of plans) done.push(...(await this.execute(p, clientId, rules, { trigger: 'AUTO' })).itemIds);
      } catch (err) {
        this.logger.error(`Ticket automático de Red para el cliente ${clientId} FAIL — ${(err as Error).message}`);
      }
    }
    return done;
  }

  private async plan(
    clientId: string, toOpen: MonitoringItemDto[], toJoinOnly: MonitoringItemDto[], rules: EffectiveMonitoringRules, now: Date,
  ): Promise<NetworkPlan[]> {
    return planClientTickets({
      toOpen, toJoinOnly, now,
      openTickets: await this.unifiAlerts.findOpenTicketsForClient(clientId),
      groupingEnabled: rules.resolve(NETWORK_GROUP_SIGNAL, clientId).enabled,
    });
  }

  private async execute(
    plan: NetworkPlan, clientId: string, rules: EffectiveMonitoringRules, actor: TicketActor,
  ): Promise<NetworkTicketResult> {
    if (plan.kind === 'join') {
      try {
        await this.odoo.postSystemNote(plan.odooTicketId, plan.items.map(joinNote).join('\n'));
      } catch (err) {
        this.logger.error(`No se pudo agregar la nota al ticket ${plan.odooTicketId}: ${(err as Error).message}`);
      }
      await this.unifiAlerts.linkAlertsToTicket(plan.items.map(toAlert), clientId, plan.odooTicketId);
      return { odooTicketId: plan.odooTicketId, itemIds: plan.items.map((i) => i.id), joined: true };
    }

    const items = plan.kind === 'group' ? plan.items : [plan.item];
    const first = items[0];
    const { title, description } = plan.kind === 'group'
      ? this.texts(NETWORK_GROUP_SIGNAL, first, rules, `${items.length} alertas de red`, groupTicketDetail(items))
      : this.texts(first.signalKey, first, rules, first.title, this.singleDetail(first));
    const route = await this.settings.get('NETWORK');
    const teamId = route.helpdeskTeamId ?? (await this.supportTeamId());
    const { odooTicketId } = await this.unifiAlerts.createTicketForAlerts(
      items.map(toAlert), clientId, teamId, route.tagIds, title, description,
    );
    this.ticketLog.record({
      odooTicketId, source: 'NETWORK', trigger: actor.trigger,
      userId: actor.trigger === 'MANUAL' ? actor.userId : null, clientId, title, sourceRef: first.id,
    });
    return { odooTicketId, itemIds: items.map((i) => i.id), joined: false };
  }

  private texts(
    signalKey: string, item: MonitoringItemDto, rules: EffectiveMonitoringRules, signal: string, detalle: string,
  ): { title: string; description: string } {
    return buildTicketTexts(rules.rule(signalKey), MONITORING_TICKET_DEFAULTS.NETWORK, {
      cliente: item.clientName, 'señal': signal, detalle,
    });
  }

  private singleDetail(item: MonitoringItemDto): string {
    const d = item.detail as NetworkItemDetail;
    return `Site: ${d.siteName}\nDispositivo: ${d.deviceName}\nMensaje: ${d.message}`;
  }

  private async supportTeamId(): Promise<number> {
    const teamId = (await this.integrationConfig.getOdoo()).supportHelpdeskTeamId;
    if (!teamId) throw new BadRequestException('No hay equipo de Odoo configurado para Red');
    return teamId;
  }
}
