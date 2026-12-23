import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { BackupsService } from '../backups/backups.service';
import { UnifiAlertsService } from '../unifi/unifi-alerts.service';
import { OdooService } from '../integrations/odoo/odoo.service';
import { UnifiSitesService } from '../unifi/unifi-sites.service';
import { ExpirationTicketsService } from '../notifications/expiration-tickets.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { Client } from '../clients/client.entity';
import type { ExpirationItemDto, ExpirationType } from '../notifications/dto/expiration-item.dto';
import { ExpirationSettingsService, ExpirationTypeSettingsView } from '../expiration-settings/expiration-settings.service';
import { MonitoringSettingsService } from './monitoring-settings.service';
import { MonitoringTicketsService } from './monitoring-tickets.service';
import { EffectiveMonitoringRules, MonitoringSignalRulesService } from './monitoring-signal-rules.service';
import { MONITORING_TICKET_DEFAULTS } from './monitoring-ticket-defaults';
import { buildTicketTexts } from './monitoring-ticket-texts';
import {
  EXPIRATION_HORIZON_DAYS, MONITORING_SOURCES,
} from './monitoring-signals.registry';
import { buildBackupItems } from './builders/backup-items.builder';
import { buildNetworkItems } from './builders/network-items.builder';
import { buildExpirationItems } from './builders/expiration-items.builder';
import type {
  BackupItemDetail,
  ExpirationItemDetail,
  MonitoringItemDto,
  MonitoringSource,
  NetworkItemDetail,
  MonitoringSourceResultDto,
  BackupSnapshotResultDto,
} from './dto/monitoring-item.dto';
import { TicketActor, TicketLogService } from '../ticket-log/ticket-log.service';
import { PrtgMutesService } from '../prtg/prtg-mutes.service';
import type { MutePrtgSensorDto } from '../prtg/dto/prtg.dto';
import { MonitoringFirstSeenService } from './monitoring-first-seen.service';
import { PrtgSnapshotStore } from './prtg/prtg-snapshot.store';
import { PrtgTicketingService } from './prtg/prtg-ticketing.service';
import { firstSeenKey } from './prtg/prtg-ticketing.rules';
import { buildPrtgView } from './prtg/prtg-view';
import { NetworkTicketingService, NetworkTicketResult } from './network/network-ticketing.service';

/** Validar un ítem de Red contra una lectura de hace menos que esto evita releer toda la cloud de UniFi. */
const NETWORK_LOOKUP_TTL_MS = 120_000;
const SOURCE_LABELS: Record<MonitoringSource, string> = {
  BACKUP: 'Backups',
  NETWORK: 'Red',
  EXPIRATION: 'Vencimientos',
  PRTG: 'PRTG',
};

/** Días hacia adelante a leer de InfraDoc: 45, o el mayor umbral por tipo si alguno lo supera. */
function expirationHorizon(settings: ExpirationTypeSettingsView[]): number {
  return Math.max(EXPIRATION_HORIZON_DAYS, ...settings.map((s) => s.daysAhead));
}

export interface AutoTicketRule {
  autoTicket: boolean;
  autoTicketSince: Date | null;
}

/** Lectura en vivo para el cron: ítems de clientes activos + cómo decidir el ticket automático de cada uno. */
export interface ActiveItemsRead {
  items: MonitoringItemDto[];
  rules: EffectiveMonitoringRules;
  unreadableClientIds: string[];
  /** Red: hosts de UniFi que no se pudieron leer (sus alertas faltan pero no se recuperaron). */
  unreadableNetworkHosts: string[];
  ticketRuleFor: (item: MonitoringItemDto) => AutoTicketRule;
}

@Injectable()
export class MonitoringService {
  private readonly logger = new Logger(MonitoringService.name);
  /** Última lectura exitosa de Red, solo en memoria del proceso: la usa getItem para no releer la cloud. */
  private lastNetworkRead: { at: number; items: MonitoringItemDto[] } | null = null;

  constructor(
    private readonly backups: BackupsService,
    private readonly unifiAlerts: UnifiAlertsService,
    private readonly unifiSites: UnifiSitesService,
    private readonly expirations: ExpirationTicketsService,
    private readonly integrationConfig: IntegrationConfigService,
    private readonly tickets: MonitoringTicketsService,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
    private readonly settings: MonitoringSettingsService,
    private readonly odoo: OdooService,
    private readonly signalRules: MonitoringSignalRulesService,
    private readonly expirationSettings: ExpirationSettingsService,
    private readonly ticketLog: TicketLogService,
    private readonly prtgStore: PrtgSnapshotStore,
    private readonly prtgTicketing: PrtgTicketingService,
    private readonly firstSeen: MonitoringFirstSeenService,
    private readonly prtgMutes: PrtgMutesService,
    private readonly networkTicketing: NetworkTicketingService,
  ) {}

  /** Una fuente que falla responde ok:false con items vacíos; nunca propaga. */
  async getSource(source: MonitoringSource): Promise<MonitoringSourceResultDto> {
    if (source === 'PRTG') return this.getPrtgSource();
    try {
      const { items } = await this.readActiveItems(source);
      if (source === 'NETWORK') this.lastNetworkRead = { at: Date.now(), items };
      return { source, ok: true, error: null, readAt: new Date().toISOString(), items };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { source, ok: false, error, readAt: new Date().toISOString(), items: [] };
    }
  }

  /**
   * PRTG: la foto del poll de 1 min (nunca le pega a PRTG) + recuperados con ticket abierto. Con PRTG caído
   * devuelve ok:false con la última foto y failingSince para el aviso del front.
   */
  private async getPrtgSource(): Promise<MonitoringSourceResultDto> {
    const snap = this.prtgStore.get();
    const base = {
      source: 'PRTG' as const, status: snap.status, ok: snap.ok, error: snap.error,
      readAt: snap.readAt, failingSince: snap.failingSince,
    };
    try {
      const [openRows, activeClientIds, firstSeen] = await Promise.all([
        this.tickets.findOpenByPrefix('PRTG:'),
        this.activeClientIds(),
        this.firstSeen.findByIds(snap.items.map(firstSeenKey)),
      ]);
      const items = buildPrtgView({
        items: snap.items, openRows, activeClientIds, firstSeen: new Map(firstSeen.map((r) => [r.itemId, r])),
      });
      return { ...base, items };
    } catch (err) {
      return { ...base, ok: false, error: err instanceof Error ? err.message : String(err), items: [] };
    }
  }

  /** Silencia un sensor desde el drawer y lo refleja en la foto sin esperar al próximo poll. */
  async mutePrtgSensor(dto: MutePrtgSensorDto, userId: string): Promise<void> {
    await this.prtgMutes.mute(dto.sensorObjid, dto.sensorName, dto.deviceName, dto.reason, userId);
    this.prtgStore.markMuted(dto.sensorObjid);
  }

  /**
   * Lectura en vivo de una fuente con catálogo (solo clientes activos) + las reglas usadas para leerla.
   * Rechaza si la lectura falla: quien la usa (cron) necesita distinguir "sin ítems" de "no se pudo leer".
   */
  async readActiveItems(source: MonitoringSource): Promise<ActiveItemsRead> {
    const rules = await this.signalRules.getEffective();
    const read = await this.readItems(source, rules);
    const items = await this.onlyActiveClients(read.items);
    const ticketRuleFor = source === 'EXPIRATION'
      ? await this.expirationTicketRules()
      : (item: MonitoringItemDto): AutoTicketRule => rules.rule(item.signalKey);
    return {
      items, rules, unreadableClientIds: read.unreadableClientIds,
      unreadableNetworkHosts: read.unreadableNetworkHosts ?? [], ticketRuleFor,
    };
  }

  /**
   * Vencimientos: el ticket automático se decide por tipo (detail.type), no por señal, para que un
   * vencido vaya al equipo de su tipo. Solo tipos activos y con equipo.
   */
  private async expirationTicketRules(): Promise<(item: MonitoringItemDto) => AutoTicketRule> {
    const byType = new Map((await this.expirationSettings.getAll()).map((s) => [s.type as string, s]));
    return (item) => {
      const s = byType.get((item.detail as ExpirationItemDetail).type);
      if (!s) return { autoTicket: false, autoTicketSince: null };
      return { autoTicket: s.enabled && s.helpdeskTeamId != null, autoTicketSince: s.autoTicketSince };
    };
  }

  /**
   * Backups, etapa 1: lo último guardado en el snapshot diario, instantáneo. Nunca resuelve tickets
   * (los datos pueden ser viejos). Los clientes sin snapshot no aparecen hasta su lectura en vivo.
   */
  async getBackupSnapshot(): Promise<BackupSnapshotResultDto> {
    const readAt = new Date().toISOString();
    try {
      const [statuses, monitored, active, rules] = await Promise.all([
        this.backups.getLastSnapshot(),
        this.backups.getMonitoredClientIds(),
        this.activeClientIds(),
        this.signalRules.getEffective(),
      ]);
      const saved = statuses.filter((s) => s.isSnapshot === true);
      const items = await this.tickets.attachOpenTickets(buildBackupItems(saved, rules.resolve), false);
      return {
        source: 'BACKUP', ok: true, error: null, readAt,
        items: items.filter((i) => i.clientId !== null && active.has(i.clientId)),
        pendingClientIds: monitored.filter((id) => active.has(id)),
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { source: 'BACKUP', ok: false, error, readAt, items: [], pendingClientIds: [] };
    }
  }

  /** Backups, etapa 2: lectura en vivo de un cliente. Solo puede resolver tickets de ese cliente. */
  async getBackupClient(clientId: string): Promise<MonitoringSourceResultDto> {
    const readAt = new Date().toISOString();
    try {
      const [status, rules] = await Promise.all([
        this.backups.getMonitoredClientStatus(clientId),
        this.signalRules.getEffective(),
      ]);
      const unreadable = new Set(
        status.monitored !== false && (status.status === 'disconnected' || status.status === 'no_data')
          ? [status.clientId] : [],
      );
      const items = await this.tickets.attachOpenTickets(buildBackupItems([status], rules.resolve), true, unreadable, clientId);
      return { source: 'BACKUP', ok: true, error: null, readAt, items: await this.onlyActiveClients(items) };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { source: 'BACKUP', ok: false, error, readAt, items: [] };
    }
  }

  private async activeClientIds(): Promise<Set<string>> {
    const active = await this.clientRepo.find({ where: { isActive: true }, select: { id: true } });
    return new Set(active.map((c) => c.id));
  }

  /** Clientes archivados (ej. leads que dejaron de ser clientes) o sin vínculo en InfraOps quedan fuera de Monitoreo. */
  private async onlyActiveClients(items: MonitoringItemDto[]): Promise<MonitoringItemDto[]> {
    if (!items.length) return items;
    const ids = await this.activeClientIds();
    return items.filter((i) => i.clientId !== null && ids.has(i.clientId));
  }

  /**
   * Busca un ítem activo para abrirle ticket sin releer toda la fuente: BACKUP lee en vivo solo el
   * cliente del id, NETWORK reusa la última lectura si es reciente (< 2 min) y EXPIRATION lee InfraDoc
   * una vez, devolviendo además el vencimiento crudo para armar el ticket con esa misma lectura.
   */
  async getItem(itemId: string): Promise<MonitoringItemDto> {
    return (await this.lookupItem(itemId)).item;
  }

  private async lookupItem(itemId: string): Promise<{ item: MonitoringItemDto; expiration?: ExpirationItemDto }> {
    const prefix = itemId.split(':')[0] as MonitoringSource;
    if (!MONITORING_SOURCES.includes(prefix)) throw new NotFoundException(`Ítem ${itemId} no encontrado`);

    switch (prefix) {
      case 'BACKUP':
        return { item: this.findIn(await this.getBackupClient(itemId.split(':')[1]), itemId) };
      case 'NETWORK': {
        const recent = this.lastNetworkRead;
        const cached = recent && Date.now() - recent.at < NETWORK_LOOKUP_TTL_MS
          ? recent.items.find((i) => i.id === itemId)
          : undefined;
        return { item: cached ?? this.findIn(await this.getSource('NETWORK'), itemId) };
      }
      case 'EXPIRATION': {
        const read = await this.readExpirations();
        const item = (await this.onlyActiveClients(read.items)).find((i) => i.id === itemId);
        if (!item) throw new NotFoundException(`Ítem ${itemId} no encontrado`);
        return { item, expiration: this.matchExpiration(read.raw, item) };
      }
      case 'PRTG': {
        const snap = this.prtgStore.get();
        return { item: this.findIn({ source: 'PRTG', ok: snap.ok, error: snap.error, readAt: '', items: snap.items }, itemId) };
      }
    }
  }

  private findIn(result: MonitoringSourceResultDto, itemId: string): MonitoringItemDto {
    if (!result.ok) {
      throw new ServiceUnavailableException(`Sin lectura de ${result.source}: ${result.error}`);
    }
    const found = result.items.find((i) => i.id === itemId);
    if (!found) throw new NotFoundException(`Ítem ${itemId} no encontrado`);
    return found;
  }

  /**
   * Abre el ticket de Odoo de un ítem activo (validaciones de la acción manual). Nunca crea un segundo ticket.
   * Red: agrupa con las demás alertas del cliente o se suma a su ticket abierto (itemIds = todos los afectados).
   */
  async createTicket(itemId: string, userId: string): Promise<NetworkTicketResult> {
    const { item, expiration } = await this.lookupItem(itemId);
    const single = ({ odooTicketId }: { odooTicketId: number }): NetworkTicketResult =>
      ({ odooTicketId, itemIds: [itemId], joined: false });
    if (item.source === 'PRTG') {
      return single(await this.prtgTicketing.openManual(item, await this.signalRules.getEffective(), userId));
    }
    if (item.odooTicketId != null) throw new ConflictException('Este ítem ya tiene un ticket de Odoo');
    if (item.severity !== 'CRIT' && item.severity !== 'WARN') {
      throw new BadRequestException('Solo se abren tickets de ítems activos');
    }
    if (!item.clientId) throw new BadRequestException('El cliente no está vinculado en InfraOps');
    const rules = await this.signalRules.getEffective();
    if (item.source === 'NETWORK') {
      return this.networkTicketing.openManual(item, await this.networkClientItems(item), rules, userId);
    }
    return single(await this.openTicketForItem(item, rules, expiration, { trigger: 'MANUAL', userId }));
  }

  /** Alertas activas en curso del mismo cliente sin ticket abierto (lectura reciente si la hay, si no en vivo). */
  private async networkClientItems(item: MonitoringItemDto): Promise<MonitoringItemDto[]> {
    const recent = this.lastNetworkRead;
    const items = recent && Date.now() - recent.at < NETWORK_LOOKUP_TTL_MS
      ? recent.items
      : (await this.getSource('NETWORK')).items;
    // Una WAN ya recuperada solo entra si es la elegida: no arrastrar cortes viejos al ticket agrupado.
    return items.filter((i) => i.clientId === item.clientId && i.odooTicketId == null
      && (i.severity === 'CRIT' || i.severity === 'WARN')
      && (i.id === item.id || (i.detail as NetworkItemDetail).ongoing));
  }

  /**
   * Abre el ticket de un ítem ya validado, con los textos de la regla de su señal (o los default de la fuente).
   * actor: quien lo abre (manual desde el drawer o el cron), para el registro de tickets.
   */
  async openTicketForItem(
    item: MonitoringItemDto, rules: EffectiveMonitoringRules, expiration: ExpirationItemDto | undefined,
    actor: TicketActor,
  ): Promise<{ odooTicketId: number }> {
    if (!item.clientId) throw new BadRequestException('El cliente no está vinculado en InfraOps');
    switch (item.source) {
      case 'BACKUP':
        return this.createBackupTicket(item, item.clientId, rules, actor);
      case 'NETWORK':
        // Agrupación por cliente: el manual va por createTicket y el automático por la corrida de Red.
        throw new BadRequestException('Los tickets automáticos de Red los abre su corrida');
      case 'EXPIRATION':
        return this.createExpirationTicket(item, actor, expiration);
      case 'PRTG':
        // Los automáticos los abre el poll de PRTG (agrupación, cobertura padre/hijo); acá solo el manual.
        if (actor.trigger !== 'MANUAL') throw new BadRequestException('Los tickets automáticos de PRTG los abre su poll');
        return this.prtgTicketing.openManual(item, rules, actor.userId);
    }
  }

  private recordTicket(
    item: MonitoringItemDto, clientId: string, odooTicketId: number, title: string, actor: TicketActor,
  ): void {
    this.ticketLog.record({
      odooTicketId,
      source: item.source === 'NETWORK' || item.source === 'PRTG' ? item.source : 'BACKUP',
      trigger: actor.trigger,
      userId: actor.trigger === 'MANUAL' ? actor.userId : null,
      clientId,
      title,
      sourceRef: item.id,
    });
  }

  private async supportTeamId(source: MonitoringSource): Promise<number> {
    const odooConfig = await this.integrationConfig.getOdoo();
    const teamId = odooConfig.supportHelpdeskTeamId;
    if (!teamId) throw new BadRequestException(`No hay equipo de Odoo configurado para ${SOURCE_LABELS[source]}`);
    return teamId;
  }

  private ticketTexts(
    item: MonitoringItemDto, source: 'BACKUP' | 'NETWORK', rules: EffectiveMonitoringRules, detalle: string,
  ): { title: string; description: string } {
    return buildTicketTexts(
      rules.rule(item.signalKey), MONITORING_TICKET_DEFAULTS[source], { cliente: item.clientName, 'señal': item.title, detalle },
    );
  }

  private async createBackupTicket(
    item: MonitoringItemDto, clientId: string, rules: EffectiveMonitoringRules, actor: TicketActor,
  ): Promise<{ odooTicketId: number }> {
    // Chequeo previo: evita crear el ticket de Odoo si ya hay uno abierto para este ítem.
    if (await this.tickets.findOpen(item.id)) {
      throw new ConflictException('Este ítem ya tiene un ticket de Odoo');
    }
    const route = await this.settings.get('BACKUP');
    const teamId = route.helpdeskTeamId ?? (await this.supportTeamId('BACKUP'));

    const detail = item.detail as BackupItemDetail;
    const detalle = item.signalKey === 'backup.no_data'
      ? 'No se pudo leer el estado de backups del cliente (sin conexión con el servidor de backup)'
      : detail.jobs
        .filter((j) => detail.affectedJobIds.includes(j.jobId))
        .map((j) => `${j.jobName} — ${j.lastResult ?? 'sin resultado'} — ${j.lastMessage ?? ''}`)
        .join('\n');
    const { title, description } = this.ticketTexts(item, 'BACKUP', rules, detalle);

    const odooTicketId = await this.odoo.createDeviationTicket(clientId, teamId, route.tagIds, title, description);
    try {
      await this.tickets.save(item.id, clientId, odooTicketId);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        this.logger.warn(
          `Doble apertura de ${item.id}: el ticket Odoo ${odooTicketId} pudo quedar duplicado, revisar en Odoo`,
        );
        throw new ConflictException('Este ítem ya tiene un ticket de Odoo');
      }
      throw err;
    }
    this.recordTicket(item, clientId, odooTicketId, title, actor);
    return { odooTicketId };
  }

  // Sin el vencimiento crudo (cron), se lee InfraDoc en vivo (sin cache) para pasar el ExpirationItemDto
  // completo al método que también usa el cron; el ítem de monitoreo no trae el id numérico de cliente InfraDoc.
  private async createExpirationTicket(
    item: MonitoringItemDto, actor: TicketActor, expiration?: ExpirationItemDto,
  ): Promise<{ odooTicketId: number }> {
    const live = expiration
      ?? this.matchExpiration(
        await this.expirations.getExpirationsWithTickets(expirationHorizon(await this.expirationSettings.getAll())), item,
      );
    if (!live) throw new NotFoundException(`Ítem ${item.id} no encontrado`);
    return { odooTicketId: await this.expirations.createTicketForItem(live, actor) };
  }

  private matchExpiration(raw: ExpirationItemDto[], item: MonitoringItemDto): ExpirationItemDto | undefined {
    const { type, expireDate } = item.detail as ExpirationItemDetail;
    const sourceId = item.id.slice(`EXPIRATION:${type}:`.length, -(expireDate.length + 1));
    return raw.find((e) => e.type === type && e.sourceId === sourceId && e.expireDate === expireDate);
  }

  private async readExpirations(): Promise<{ items: MonitoringItemDto[]; raw: ExpirationItemDto[] }> {
    const typeSettings = await this.expirationSettings.getAll();
    const [raw, clients] = await Promise.all([
      this.expirations.getExpirationsWithTickets(expirationHorizon(typeSettings)),
      this.clientRepo.find({ where: { infradocId: Not(IsNull()), isActive: true } }),
    ]);
    const thresholds = Object.fromEntries(
      typeSettings.map((s) => [s.type, s.daysAhead]),
    ) as Record<ExpirationType, number>;
    const clientIdByInfradocId = new Map<number, string>();
    for (const c of clients) if (c.infradocId != null) clientIdByInfradocId.set(c.infradocId, c.id);
    return { items: buildExpirationItems(raw, thresholds, clientIdByInfradocId), raw };
  }

  private async readItems(
    source: MonitoringSource, rules: EffectiveMonitoringRules,
  ): Promise<{ items: MonitoringItemDto[]; unreadableClientIds: string[]; unreadableNetworkHosts?: string[] }> {
    switch (source) {
      case 'BACKUP': {
        const statuses = await this.backups.getAllClientStatuses();
        const unreadable = new Set(
          statuses
            .filter((st) => st.monitored !== false && (st.status === 'disconnected' || st.status === 'no_data'))
            .map((st) => st.clientId),
        );
        const items = await this.tickets.attachOpenTickets(buildBackupItems(statuses, rules.resolve), true, unreadable);
        return { items, unreadableClientIds: [...unreadable] };
      }
      case 'NETWORK': {
        const [read, sites] = await Promise.all([
          this.unifiAlerts.getAlertsRead(),
          this.unifiSites.findEnabled(),
        ]);
        return {
          items: buildNetworkItems(read.alerts, sites, rules.resolve), unreadableClientIds: [],
          unreadableNetworkHosts: read.unreadableHostIds,
        };
      }
      case 'EXPIRATION':
        return { items: (await this.readExpirations()).items, unreadableClientIds: [] };
      case 'PRTG': {
        const snap = this.prtgStore.get();
        if (!snap.ok) throw new Error(snap.error ?? 'Sin lectura de PRTG');
        return { items: snap.items, unreadableClientIds: [] };
      }
    }
  }
}
