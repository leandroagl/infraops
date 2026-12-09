import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { BackupsService } from '../backups/backups.service';
import { UnifiAlertsService } from '../unifi/unifi-alerts.service';
import { UnifiAutoConfigService } from '../unifi/unifi-auto-config.service';
import { OdooService } from '../integrations/odoo/odoo.service';
import { UnifiSitesService } from '../unifi/unifi-sites.service';
import { ExpirationTicketsService } from '../notifications/expiration-tickets.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { Client } from '../clients/client.entity';
import type { ExpirationType } from '../notifications/dto/expiration-item.dto';
import { MonitoringSettingsService } from './monitoring-settings.service';
import { MonitoringTicketsService } from './monitoring-tickets.service';
import {
  EXPIRATION_DEFAULT_THRESHOLD_DAYS, EXPIRATION_HORIZON_DAYS, MONITORING_SOURCES,
} from './monitoring-signals.registry';
import { buildBackupItems } from './builders/backup-items.builder';
import { buildNetworkItems } from './builders/network-items.builder';
import { buildExpirationItems } from './builders/expiration-items.builder';
import type {
  BackupItemDetail,
  ExpirationItemDetail,
  NetworkItemDetail,
  MonitoringItemDto,
  MonitoringSource,
  MonitoringSourceResultDto,
  BackupSnapshotResultDto,
} from './dto/monitoring-item.dto';

const EXPIRATION_TYPES: ExpirationType[] = ['asset_warranty', 'certificate', 'domain', 'software'];
const SOURCE_LABELS: Record<MonitoringSource, string> = {
  BACKUP: 'Backups',
  NETWORK: 'Red',
  EXPIRATION: 'Vencimientos',
};

@Injectable()
export class MonitoringService {
  private readonly logger = new Logger(MonitoringService.name);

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
    private readonly unifiAutoConfig: UnifiAutoConfigService,
  ) {}

  /** Una fuente que falla responde ok:false con items vacíos; nunca propaga. */
  async getSource(source: MonitoringSource): Promise<MonitoringSourceResultDto> {
    try {
      const items = await this.onlyActiveClients(await this.readItems(source));
      return { source, ok: true, error: null, readAt: new Date().toISOString(), items };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { source, ok: false, error, readAt: new Date().toISOString(), items: [] };
    }
  }

  /**
   * Backups, etapa 1: lo último guardado en el snapshot diario, instantáneo. Nunca resuelve tickets
   * (los datos pueden ser viejos). Los clientes sin snapshot no aparecen hasta su lectura en vivo.
   */
  async getBackupSnapshot(): Promise<BackupSnapshotResultDto> {
    const readAt = new Date().toISOString();
    try {
      const [statuses, monitored, active] = await Promise.all([
        this.backups.getLastSnapshot(),
        this.backups.getMonitoredClientIds(),
        this.activeClientIds(),
      ]);
      const saved = statuses.filter((s) => s.isSnapshot === true);
      const items = await this.tickets.attachOpenTickets(buildBackupItems(saved), false);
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
      const status = await this.backups.getMonitoredClientStatus(clientId);
      const unreadable = new Set(
        status.monitored !== false && (status.status === 'disconnected' || status.status === 'no_data')
          ? [status.clientId] : [],
      );
      const items = await this.tickets.attachOpenTickets(buildBackupItems([status]), true, unreadable, clientId);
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

  async getItem(itemId: string): Promise<MonitoringItemDto> {
    const prefix = itemId.split(':')[0] as MonitoringSource;
    if (!MONITORING_SOURCES.includes(prefix)) throw new NotFoundException(`Ítem ${itemId} no encontrado`);

    const result = await this.getSource(prefix);
    if (!result.ok) {
      throw new ServiceUnavailableException(`Sin lectura de ${prefix}: ${result.error}`);
    }
    const found = result.items.find((i) => i.id === itemId);
    if (!found) throw new NotFoundException(`Ítem ${itemId} no encontrado`);
    return found;
  }

  /** Abre el ticket de Odoo de un ítem activo según su fuente. Nunca crea un segundo ticket. */
  async createTicket(itemId: string): Promise<{ odooTicketId: number }> {
    const item = await this.getItem(itemId);
    if (item.odooTicketId != null) throw new ConflictException('Este ítem ya tiene un ticket de Odoo');
    if (item.severity !== 'CRIT' && item.severity !== 'WARN') {
      throw new BadRequestException('Solo se abren tickets de ítems activos');
    }
    if (!item.clientId) throw new BadRequestException('El cliente no está vinculado en InfraOps');

    switch (item.source) {
      case 'BACKUP':
        return this.createBackupTicket(item, item.clientId);
      case 'NETWORK':
        return this.createNetworkTicket(item, item.clientId);
      case 'EXPIRATION':
        return this.createExpirationTicket(item);
    }
  }

  private async supportTeamId(source: MonitoringSource): Promise<number> {
    const odooConfig = await this.integrationConfig.getOdoo();
    const teamId = odooConfig.supportHelpdeskTeamId;
    if (!teamId) throw new BadRequestException(`No hay equipo de Odoo configurado para ${SOURCE_LABELS[source]}`);
    return teamId;
  }

  private async createBackupTicket(item: MonitoringItemDto, clientId: string): Promise<{ odooTicketId: number }> {
    // Chequeo previo: evita crear el ticket de Odoo si ya hay uno abierto para este ítem.
    if (await this.tickets.findOpen(item.id)) {
      throw new ConflictException('Este ítem ya tiene un ticket de Odoo');
    }
    const route = await this.settings.get('BACKUP');
    const teamId = route.helpdeskTeamId ?? (await this.supportTeamId('BACKUP'));

    const detail = item.detail as BackupItemDetail;
    const description = item.signalKey === 'backup.no_data'
      ? 'No se pudo leer el estado de backups del cliente (sin conexión con el servidor de backup)'
      : detail.jobs
        .filter((j) => detail.affectedJobIds.includes(j.jobId))
        .map((j) => `${j.jobName} — ${j.lastResult ?? 'sin resultado'} — ${j.lastMessage ?? ''}`)
        .join('\n');

    const odooTicketId = await this.odoo.createDeviationTicket(
      clientId, teamId, route.tagIds, `[Backup] ${item.clientName}: ${item.title}`, description,
    );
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
    return { odooTicketId };
  }

  private async createNetworkTicket(item: MonitoringItemDto, clientId: string): Promise<{ odooTicketId: number }> {
    const auto = await this.unifiAutoConfig.get();
    const teamId = auto.helpdeskTeamId ?? (await this.supportTeamId('NETWORK'));
    const detail = item.detail as NetworkItemDetail;
    return this.unifiAlerts.createManualTicket(
      item.id.slice('NETWORK:'.length), detail.siteId, clientId, teamId, auto.tagIds,
    );
  }

  // Se vuelve a leer el vencimiento de InfraDoc (en vivo, sin cache) para pasar el ExpirationItemDto
  // completo al método que también usa el cron; el ítem de monitoreo no trae el id numérico de cliente InfraDoc.
  private async createExpirationTicket(item: MonitoringItemDto): Promise<{ odooTicketId: number }> {
    const { type, expireDate } = item.detail as ExpirationItemDetail;
    const sourceId = item.id.slice(`EXPIRATION:${type}:`.length, -(expireDate.length + 1));
    const live = (await this.expirations.getExpirationsWithTickets(EXPIRATION_HORIZON_DAYS)).find(
      (e) => e.type === type && e.sourceId === sourceId && e.expireDate === expireDate,
    );
    if (!live) throw new NotFoundException(`Ítem ${item.id} no encontrado`);
    return { odooTicketId: await this.expirations.createTicketForItem(live) };
  }

  private async readItems(source: MonitoringSource): Promise<MonitoringItemDto[]> {
    switch (source) {
      case 'BACKUP': {
        const statuses = await this.backups.getAllClientStatuses();
        const unreadable = new Set(
          statuses
            .filter((st) => st.monitored !== false && (st.status === 'disconnected' || st.status === 'no_data'))
            .map((st) => st.clientId),
        );
        return this.tickets.attachOpenTickets(buildBackupItems(statuses), true, unreadable);
      }
      case 'NETWORK': {
        const [alerts, sites] = await Promise.all([
          this.unifiAlerts.getAlerts(),
          this.unifiSites.findEnabled(),
        ]);
        return buildNetworkItems(alerts, sites);
      }
      case 'EXPIRATION': {
        const [items, odoo, clients] = await Promise.all([
          this.expirations.getExpirationsWithTickets(EXPIRATION_HORIZON_DAYS),
          this.integrationConfig.getOdoo(),
          this.clientRepo.find({ where: { infradocId: Not(IsNull()), isActive: true } }),
        ]);
        const thresholds = Object.fromEntries(
          EXPIRATION_TYPES.map((t) => [t, odoo.expirationsTypeConfigs?.[t]?.daysAhead ?? EXPIRATION_DEFAULT_THRESHOLD_DAYS]),
        ) as Record<ExpirationType, number>;
        const clientIdByInfradocId = new Map<number, string>();
        for (const c of clients) if (c.infradocId != null) clientIdByInfradocId.set(c.infradocId, c.id);
        return buildExpirationItems(items, thresholds, clientIdByInfradocId);
      }
    }
  }
}
