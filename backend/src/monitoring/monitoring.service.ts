import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { BackupsService } from '../backups/backups.service';
import { UnifiAlertsService } from '../unifi/unifi-alerts.service';
import { UnifiSitesService } from '../unifi/unifi-sites.service';
import { ExpirationTicketsService } from '../notifications/expiration-tickets.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { Client } from '../clients/client.entity';
import type { ExpirationType } from '../notifications/dto/expiration-item.dto';
import { MonitoringTicketsService } from './monitoring-tickets.service';
import { buildBackupItems } from './builders/backup-items.builder';
import { buildNetworkItems } from './builders/network-items.builder';
import { buildExpirationItems } from './builders/expiration-items.builder';
import type {
  MonitoringItemDto,
  MonitoringSource,
  MonitoringSourceResultDto,
} from './dto/monitoring-item.dto';

const EXPIRATION_TYPES: ExpirationType[] = ['asset_warranty', 'certificate', 'domain', 'software'];
const DEFAULT_THRESHOLD_DAYS = 15;
const EXPIRATION_HORIZON_DAYS = 90;
const SOURCES: MonitoringSource[] = ['BACKUP', 'NETWORK', 'EXPIRATION'];

@Injectable()
export class MonitoringService {
  constructor(
    private readonly backups: BackupsService,
    private readonly unifiAlerts: UnifiAlertsService,
    private readonly unifiSites: UnifiSitesService,
    private readonly expirations: ExpirationTicketsService,
    private readonly integrationConfig: IntegrationConfigService,
    private readonly tickets: MonitoringTicketsService,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
  ) {}

  /** Una fuente que falla responde ok:false con items vacíos; nunca propaga. */
  async getSource(source: MonitoringSource): Promise<MonitoringSourceResultDto> {
    try {
      const items = await this.readItems(source);
      return { source, ok: true, error: null, readAt: new Date().toISOString(), items };
    } catch (err) {
      if (source === 'BACKUP') await this.tickets.attachOpenTickets([], false);
      const error = err instanceof Error ? err.message : String(err);
      return { source, ok: false, error, readAt: new Date().toISOString(), items: [] };
    }
  }

  async getItem(itemId: string): Promise<MonitoringItemDto> {
    const prefix = itemId.split(':')[0] as MonitoringSource;
    if (!SOURCES.includes(prefix)) throw new NotFoundException(`Ítem ${itemId} no encontrado`);

    const result = await this.getSource(prefix);
    if (!result.ok) {
      throw new ServiceUnavailableException(`Sin lectura de ${prefix}: ${result.error}`);
    }
    const found = result.items.find((i) => i.id === itemId);
    if (!found) throw new NotFoundException(`Ítem ${itemId} no encontrado`);
    return found;
  }

  private async readItems(source: MonitoringSource): Promise<MonitoringItemDto[]> {
    switch (source) {
      case 'BACKUP': {
        const statuses = await this.backups.getAllClientStatuses();
        return this.tickets.attachOpenTickets(buildBackupItems(statuses), true);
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
          this.clientRepo.find({ where: { infradocId: Not(IsNull()) } }),
        ]);
        const thresholds = Object.fromEntries(
          EXPIRATION_TYPES.map((t) => [t, odoo.expirationsTypeConfigs?.[t]?.daysAhead ?? DEFAULT_THRESHOLD_DAYS]),
        ) as Record<ExpirationType, number>;
        const clientIdByInfradocId = new Map<number, string>();
        for (const c of clients) if (c.infradocId != null) clientIdByInfradocId.set(c.infradocId, c.id);
        return buildExpirationItems(items, thresholds, clientIdByInfradocId);
      }
    }
  }
}
