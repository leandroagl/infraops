import { AlertWithTicketDto } from '../../unifi/dto/unifi-alert-response.dto';
import { UnifiSiteConfig } from '../../unifi/entities/unifi-site-config.entity';
import { buildNetworkItems } from './network-items.builder';
import type { SignalResolver } from '../monitoring-signal-rules.service';

const defaults: SignalResolver = () => ({ enabled: true, threshold: null });

const build = (alerts: AlertWithTicketDto[], sites: UnifiSiteConfig[], resolve: SignalResolver = defaults) =>
  buildNetworkItems(alerts, sites, resolve);

function alert(over: Partial<AlertWithTicketDto> = {}): AlertWithTicketDto {
  return {
    alertId: 'a1',
    siteId: 's1',
    siteName: 'Sede Central',
    clientId: 'c1',
    clientName: 'Cliente Uno',
    severity: 'critical',
    type: 'wan_down',
    message: 'WAN down',
    deviceName: 'UDM-Pro',
    deviceModel: 'UDM Pro',
    hostId: 'h1',
    lastSeen: '2026-12-08T10:00:00Z',
    odooTicketId: null,
    closedTicketId: null,
    ongoing: true,
    ...over,
  };
}

function site(over: Partial<UnifiSiteConfig> = {}): UnifiSiteConfig {
  return {
    id: 'cfg1',
    clientId: 'c1',
    clientName: 'Cliente Uno',
    siteId: 's1',
    siteName: 'Sede Central',
    isEnabled: true,
    createdAt: new Date(),
    ...over,
  };
}

describe('buildNetworkItems', () => {
  it('copia en curso y ticket cerrado de la alerta', () => {
    const [item] = build([alert({ ongoing: false, closedTicketId: 99 })], []);
    expect(item.detail).toMatchObject({ ongoing: false, closedTicketId: 99 });
  });

  it('el ítem "Red sin alertas" no está en curso ni tiene ticket cerrado', () => {
    const [ok] = build([], [site()]);
    expect(ok.detail).toMatchObject({ ongoing: false, closedTicketId: null });
  });

  it('wan_down -> CRIT with site/device subtitle and ticket copied', () => {
    const [item] = build([alert({ odooTicketId: 321 })], []);
    expect(item).toMatchObject({
      id: 'NETWORK:a1',
      source: 'NETWORK',
      signalKey: 'network.wan_down',
      provider: 'UniFi',
      severity: 'CRIT',
      clientId: 'c1',
      clientName: 'Cliente Uno',
      title: 'WAN caída',
      subtitle: 'Sede Central · UDM-Pro',
      count: 1,
      since: '2026-12-08T10:00:00Z',
      odooTicketId: 321,
    });
    expect(item.detail).toEqual({
      kind: 'NETWORK',
      siteId: 's1',
      siteName: 'Sede Central',
      deviceName: 'UDM-Pro',
      deviceModel: 'UDM Pro',
      alertType: 'wan_down',
      message: 'WAN down',
      ongoing: true,
      closedTicketId: null,
    });
  });

  it.each([
    ['device_offline', 'WARN', 'Dispositivo offline'],
    ['wan_failover', 'WARN', 'WAN en failover'],
    ['console_offline', 'CRIT', 'Controller offline'],
  ] as const)('%s -> %s "%s"', (type, severity, title) => {
    const [item] = build([alert({ type })], []);
    expect(item.signalKey).toBe(`network.${type}`);
    expect(item.severity).toBe(severity);
    expect(item.title).toBe(title);
  });

  it('client with enabled sites and no alerts -> one OK item', () => {
    const items = build([], [site(), site({ id: 'cfg2', siteId: 's2' })]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'NETWORK:c1:ok',
      signalKey: 'network.ok',
      severity: 'OK',
      title: 'Red sin alertas',
      subtitle: '2 sites',
      clientId: 'c1',
      clientName: 'Cliente Uno',
      provider: 'UniFi',
    });
  });

  it('client with alerts gets no OK item; disabled sites ignored', () => {
    const items = build(
      [alert()],
      [site(), site({ id: 'cfg3', clientId: 'c2', clientName: 'Dos', isEnabled: false })],
    );
    expect(items.map((i) => i.id)).toEqual(['NETWORK:a1']);
  });

  it('señal apagada -> sin ítem de esa alerta', () => {
    const off: SignalResolver = (key) => ({ enabled: key !== 'network.device_offline', threshold: null });
    const items = build([alert({ type: 'device_offline' }), alert({ alertId: 'a2', type: 'wan_down' })], [], off);
    expect(items.map((i) => i.id)).toEqual(['NETWORK:a2']);
  });

  it('señal apagada y era la única alerta del cliente con site habilitado -> network.ok', () => {
    const off: SignalResolver = (key) => ({ enabled: key !== 'network.device_offline', threshold: null });
    const items = build([alert({ type: 'device_offline' })], [site()], off);
    expect(items.map((i) => i.signalKey)).toEqual(['network.ok']);
  });
});
