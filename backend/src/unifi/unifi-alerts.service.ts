import { ConflictException, Injectable } from '@nestjs/common';
import { resolveUnifiModelName } from '../integrations/unifi/unifi-model-names';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UnifiSitesService } from './unifi-sites.service';
import { UnifiService } from '../integrations/unifi/unifi.service';
import { UnifiLocalService } from '../integrations/unifi/unifi-local.service';
import { extractWanIssues } from '../integrations/unifi/unifi-wan-issues';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { OdooService } from '../integrations/odoo/odoo.service';
import { UnifiTicket } from './entities/unifi-ticket.entity';
import { AlertWithTicketDto } from './dto/unifi-alert-response.dto';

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
    const sites = await this.sitesSvc.findEnabled();
    if (sites.length === 0) return [];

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
        });
      }

      const sharedSites = hostSiteCount.get(hostId) ?? 0;

      if (sharedSites > 1) {
        // host compartido: usar API local si está configurada
        if (!localCfg.url) continue;
        try {
          const localSiteId = await this.unifiLocalSvc.findLocalSiteByName(localCfg.url, localCfg.apiKey, site.siteName);
          if (!localSiteId) continue;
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
            });
          }
        } catch {
          // si la API local falla para este site, lo saltamos silenciosamente
        }
        continue;
      }

      const hostData = allDevices.get(hostId);
      if (!hostData) continue;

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
        });
      }
    }

    const tickets = await this.ticketRepo.find();
    const ticketByAlertId = new Map(tickets.map(t => [t.alertId, t.odooTicketId]));

    return alerts.map(a => ({
      ...a,
      odooTicketId: ticketByAlertId.get(a.alertId) ?? null,
    }));
  }

  async createTicket(
    alertId: string,
    siteId: string,
    clientId: string,
    helpdeskTeamId: number,
    tagIds: number[],
    title: string,
    description: string,
  ): Promise<{ odooTicketId: number }> {
    const existing = await this.ticketRepo.findOne({ where: { alertId } });
    if (existing) throw new ConflictException('Esta alerta ya tiene un ticket de Odoo asociado');

    const odooTicketId = await this.odooSvc.createDeviationTicket(
      clientId,
      helpdeskTeamId,
      tagIds,
      title,
      description,
    );

    await this.ticketRepo.save({ alertId, siteId, clientId, odooTicketId, createdAt: new Date() });
    return { odooTicketId };
  }
}
