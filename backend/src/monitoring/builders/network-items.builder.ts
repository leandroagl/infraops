import type { AlertWithTicketDto } from '../../unifi/dto/unifi-alert-response.dto';
import type { UnifiSiteConfig } from '../../unifi/entities/unifi-site-config.entity';
import type { MonitoringItemDto } from '../dto/monitoring-item.dto';
import { getMonitoringSignal } from '../monitoring-signals.registry';
import type { SignalResolver } from '../monitoring-signal-rules.service';

const TITLES: Record<AlertWithTicketDto['type'], string> = {
  wan_down: 'WAN caída',
  device_offline: 'Dispositivo offline',
  wan_failover: 'WAN en failover',
  console_offline: 'Controller offline',
};

export function buildNetworkItems(
  alerts: AlertWithTicketDto[],
  enabledSites: UnifiSiteConfig[],
  resolve: SignalResolver,
): MonitoringItemDto[] {
  const items: MonitoringItemDto[] = [];

  for (const alert of alerts) {
    const title = TITLES[alert.type];
    // Alert types outside the registry are not monitored.
    if (!title) continue;
    const signal = getMonitoringSignal(`network.${alert.type}`);
    if (!resolve(signal.key, alert.clientId).enabled) continue;
    items.push({
      id: `NETWORK:${alert.alertId}`,
      source: 'NETWORK',
      signalKey: signal.key,
      provider: 'UniFi',
      severity: signal.defaultSeverity,
      clientId: alert.clientId,
      clientName: alert.clientName,
      title,
      subtitle: `${alert.siteName} · ${alert.deviceName}`,
      count: 1,
      since: alert.lastSeen,
      odooTicketId: alert.odooTicketId,
      detail: {
        kind: 'NETWORK',
        siteId: alert.siteId,
        siteName: alert.siteName,
        deviceName: alert.deviceName,
        deviceModel: alert.deviceModel,
        alertType: alert.type,
        message: alert.message,
        ongoing: alert.ongoing,
        closedTicketId: alert.closedTicketId,
      },
    });
  }

  const alertedClients = new Set(items.map((i) => i.clientId));
  const sitesByClient = new Map<string, UnifiSiteConfig[]>();
  for (const site of enabledSites) {
    if (!site.isEnabled || alertedClients.has(site.clientId)) continue;
    sitesByClient.set(site.clientId, [...(sitesByClient.get(site.clientId) ?? []), site]);
  }

  for (const [clientId, sites] of sitesByClient) {
    items.push({
      id: `NETWORK:${clientId}:ok`,
      source: 'NETWORK',
      signalKey: 'network.ok',
      provider: 'UniFi',
      severity: 'OK',
      clientId,
      clientName: sites[0].clientName,
      title: 'Red sin alertas',
      subtitle: `${sites.length} sites`,
      count: 1,
      since: null,
      odooTicketId: null,
      detail: {
        kind: 'NETWORK',
        siteId: '',
        siteName: sites.map((s) => s.siteName).join(' · '),
        deviceName: '',
        deviceModel: '',
        alertType: 'ok',
        message: '',
        ongoing: false,
        closedTicketId: null,
      },
    });
  }

  return items;
}
