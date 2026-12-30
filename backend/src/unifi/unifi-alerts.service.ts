import { ConflictException, Injectable } from '@nestjs/common';
import { resolveUnifiModelName } from '../integrations/unifi/unifi-model-names';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { UnifiSitesService } from './unifi-sites.service';
import { UnifiService } from '../integrations/unifi/unifi.service';
import { UnifiLocalService } from '../integrations/unifi/unifi-local.service';
import { extractWanIssues } from '../integrations/unifi/unifi-wan-issues';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { OdooService } from '../integrations/odoo/odoo.service';
import { UnifiTicket } from './entities/unifi-ticket.entity';
import { AlertWithTicketDto, NetworkTicketAlert } from './dto/unifi-alert-response.dto';

@Injectable()
export class UnifiAlertsService {
  constructor(
    private readonly sitesSvc: UnifiSitesService,
    private readonly unifiSvc: UnifiService,
    private readonly unifiLocalSvc: UnifiLocalService,
    private readonly integrationCfg: IntegrationConfigService,
    private readonly odooSvc: OdooService,
    @InjectRepository(UnifiTicket)
    private readonly ticketRepo: Repository<UnifiTicket>,
  ) {}

  async getAlerts(): Promise<AlertWithTicketDto[]> {
    return (await this.getAlertsRead()).alerts;
  }

  /**
   * Alertas + hosts que no se pudieron leer en esta lectura (sin datos de dispositivos o API local caída):
   * sus alertas faltan, pero no se recuperaron (el ciclo de vida y el first-seen no deben tocarlas).
   */
  async getAlertsRead(): Promise<{ alerts: AlertWithTicketDto[]; unreadableHostIds: string[] }> {
    const sites = await this.sitesSvc.findEnabled();
    if (sites.length === 0) return { alerts: [], unreadableHostIds: [] };
    const unreadable = new Set<string>();

    const { apiKey } = await this.integrationCfg.getUnifiDecrypted();
    const [siteHostMap, allDevices, internetIssues] = await Promise.all([
      this.unifiSvc.getSiteHostMap(apiKey),
      this.unifiSvc.getAllDevices(apiKey),
      this.unifiSvc.getSiteInternetIssues(apiKey),
    ]);

    // contar todos los sites cloud por host (no solo los configurados) — si un host tiene
    // más de un site en la cloud, no podemos atribuir devices a sites específicos vía cloud API
    const hostSiteCount = new Map<string, number>();
    for (const hostId of siteHostMap.values()) {
      hostSiteCount.set(hostId, (hostSiteCount.get(hostId) ?? 0) + 1);
    }

    const localCfg = await this.integrationCfg.getUnifiLocalDecrypted();

    const alerts: AlertWithTicketDto[] = [];

    for (const site of sites) {
      const hostId = siteHostMap.get(site.siteId);
      if (!hostId) continue;

      // statistics.internetIssues viene por site, así que aplica también a hosts compartidos
      for (const issue of extractWanIssues(internetIssues.get(site.siteId), Date.now())) {
        const isDown = issue.type === 'wan_down';
        alerts.push({
          alertId: `${hostId}:${site.siteId}:${issue.type}:${issue.startIndex}`,
          siteId: site.siteId,
          siteName: site.siteName,
          clientId: site.clientId,
          clientName: site.clientName,
          severity: isDown ? 'critical' : 'high',
          type: issue.type,
          message: isDown
            ? 'Se detectó una caída de la conexión WAN'
            : 'Failover activo: el site está operando por el enlace WAN secundario',
          deviceName: isDown ? 'WAN caída' : 'WAN en failover',
          deviceModel: '',
          hostId,
          lastSeen: issue.lastSeen,
          odooTicketId: null,
          closedTicketId: null,
          ongoing: issue.ongoing,
        });
      }

      const sharedSites = hostSiteCount.get(hostId) ?? 0;

      if (sharedSites > 1) {
        // host compartido: usar API local si está configurada
        if (!localCfg.url) continue;
        try {
          const localSiteId = await this.unifiLocalSvc.findLocalSiteByName(localCfg.url, localCfg.apiKey, site.siteName);
          if (!localSiteId) {
            unreadable.add(hostId);
            continue;
          }
          const offlineDevices = await this.unifiLocalSvc.getSiteDevices(localCfg.url, localCfg.apiKey, localSiteId);
          for (const device of offlineDevices) {
            alerts.push({
              alertId: `${hostId}:${device._id}:offline`,
              siteId: site.siteId,
              siteName: site.siteName,
              clientId: site.clientId,
              clientName: site.clientName,
              severity: 'high',
              type: 'device_offline',
              message: `El dispositivo "${device.name}" está offline`,
              deviceName: device.name,
              deviceModel: resolveUnifiModelName(device.model),
              hostId,
              lastSeen: new Date().toISOString(),
              odooTicketId: null,
              closedTicketId: null,
              ongoing: true,
            });
          }
        } catch {
          // si la API local falla para este site, lo saltamos (y queda como ilegible)
          unreadable.add(hostId);
        }
        continue;
      }

      const hostData = allDevices.get(hostId);
      if (!hostData) {
        unreadable.add(hostId);
        continue;
      }

      for (const device of hostData.devices) {
        if (device.status !== 'offline') continue;

        alerts.push({
          alertId: `${hostId}:${device.id}:offline`,
          siteId: site.siteId,
          siteName: site.siteName,
          clientId: site.clientId,
          clientName: site.clientName,
          severity: device.isConsole ? 'critical' : 'high',
          type: device.isConsole ? 'console_offline' : 'device_offline',
          message: device.isConsole
            ? `El controller "${device.name}" está offline`
            : `El dispositivo "${device.name}" está offline`,
          deviceName: device.name,
          deviceModel: device.model,
          hostId,
          lastSeen: hostData.updatedAt,
          odooTicketId: null,
          closedTicketId: null,
          ongoing: true,
        });
      }
    }

    const tickets = await this.ticketRepo.find();
    const rowByAlertId = new Map(tickets.map(t => [t.alertId, t]));

    const withTickets = alerts.map(a => {
      const row = rowByAlertId.get(a.alertId);
      const closed = row?.closedAt != null;
      return {
        ...a,
        odooTicketId: row && !closed ? row.odooTicketId : null,
        closedTicketId: row && closed ? row.odooTicketId : null,
      };
    });
    return { alerts: withTickets, unreadableHostIds: [...unreadable] };
  }

  /**
   * Un ticket para varias alertas: una fila por alerta con el mismo número. Una alerta con ticket abierto
   * da Conflict; una con ticket cerrado se reemplaza (reapertura manual).
   */
  async createTicketForAlerts(
    alerts: NetworkTicketAlert[],
    clientId: string,
    helpdeskTeamId: number,
    tagIds: number[],
    title: string,
    description: string,
  ): Promise<{ odooTicketId: number }> {
    const existing = await this.ticketRepo.find({ where: { alertId: In(alerts.map(a => a.alertId)) } });
    if (existing.some(r => r.closedAt == null)) {
      throw new ConflictException('Esta alerta ya tiene un ticket de Odoo asociado');
    }

    const odooTicketId = await this.odooSvc.createDeviationTicket(clientId, helpdeskTeamId, tagIds, title, description);
    await this.linkAlertsToTicket(alerts, clientId, odooTicketId);
    return { odooTicketId };
  }

  /** Vincula alertas a un ticket ya existente (o recién creado): upsert por alertId, abierto y sin recuperar. */
  async linkAlertsToTicket(alerts: NetworkTicketAlert[], clientId: string, odooTicketId: number): Promise<void> {
    const createdAt = new Date();
    await this.ticketRepo.upsert(
      alerts.map(a => ({
        alertId: a.alertId, siteId: a.siteId, clientId, odooTicketId, label: a.label,
        createdAt, closedAt: null, recoveredAt: null,
      })),
      ['alertId'],
    );
  }

  /** Tickets abiertos del cliente; openedAt = primera fila vinculada. Más reciente primero. */
  async findOpenTicketsForClient(clientId: string): Promise<Array<{ odooTicketId: number; openedAt: Date }>> {
    const rows = await this.ticketRepo.find({ where: { clientId, closedAt: IsNull() } });
    const openedAt = new Map<number, Date>();
    for (const r of rows) {
      const prev = openedAt.get(r.odooTicketId);
      if (!prev || r.createdAt < prev) openedAt.set(r.odooTicketId, r.createdAt);
    }
    return [...openedAt]
      .map(([odooTicketId, at]) => ({ odooTicketId, openedAt: at }))
      .sort((x, y) => y.openedAt.getTime() - x.openedAt.getTime());
  }
}
