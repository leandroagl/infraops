import { Test } from '@nestjs/testing';
import { NetworkTicketingService } from './network-ticketing.service';
import { UnifiAlertsService } from '../../unifi/unifi-alerts.service';
import { MonitoringSettingsService } from '../monitoring-settings.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { OdooService } from '../../integrations/odoo/odoo.service';
import { TicketLogService } from '../../ticket-log/ticket-log.service';
import { EffectiveMonitoringRules } from '../monitoring-signal-rules.service';
import type { MonitoringSignalRule } from '../entities/monitoring-signal-rule.entity';
import type { MonitoringSignalClientOverride } from '../entities/monitoring-signal-client-override.entity';
import type { MonitoringItemDto } from '../dto/monitoring-item.dto';

const NOW = new Date('2026-12-23T13:00:00Z');

function item(id: string, over: Partial<MonitoringItemDto> = {}): MonitoringItemDto {
  return {
    id: `NETWORK:${id}`, source: 'NETWORK', signalKey: 'network.device_offline', provider: 'UniFi', severity: 'WARN',
    clientId: 'c1', clientName: 'Acme', title: 'Dispositivo offline', subtitle: '', count: 1, since: null, odooTicketId: null,
    detail: {
      kind: 'NETWORK', siteId: 's1', siteName: 'Sede', deviceName: id, deviceModel: '', alertType: 'device_offline',
      message: `${id} offline`, ongoing: true, closedTicketId: null,
    },
    ...over,
  };
}

const rules = (rows: Partial<MonitoringSignalRule>[] = [], overrides: Partial<MonitoringSignalClientOverride>[] = []) =>
  new EffectiveMonitoringRules(
    rows.map((r) => ({ enabled: true, autoTicket: false, autoTicketSince: null, ticketTitle: null, ticketDescription: null, ...r }) as MonitoringSignalRule),
    overrides as MonitoringSignalClientOverride[],
  );

describe('NetworkTicketingService', () => {
  let service: NetworkTicketingService;
  let unifi: { createTicketForAlerts: jest.Mock; linkAlertsToTicket: jest.Mock; findOpenTicketsForClient: jest.Mock };
  let odoo: { postSystemNote: jest.Mock };
  let ticketLog: { record: jest.Mock };

  beforeEach(async () => {
    unifi = {
      createTicketForAlerts: jest.fn().mockResolvedValue({ odooTicketId: 42 }),
      linkAlertsToTicket: jest.fn(),
      findOpenTicketsForClient: jest.fn().mockResolvedValue([]),
    };
    odoo = { postSystemNote: jest.fn() };
    ticketLog = { record: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [
        NetworkTicketingService,
        { provide: UnifiAlertsService, useValue: unifi },
        { provide: MonitoringSettingsService, useValue: { get: jest.fn().mockResolvedValue({ source: 'NETWORK', helpdeskTeamId: 8, tagIds: [2] }) } },
        { provide: IntegrationConfigService, useValue: { getOdoo: jest.fn().mockResolvedValue({ supportHelpdeskTeamId: 3 }) } },
        { provide: OdooService, useValue: odoo },
        { provide: TicketLogService, useValue: ticketLog },
      ],
    }).compile();
    service = module.get(NetworkTicketingService);
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
  });

  afterEach(() => jest.useRealTimers());

  describe('openManual', () => {
    it('3 alertas del cliente sin ticket → un ticket agrupado con las 3', async () => {
      const [a, b, c] = [item('AP1'), item('AP2'), item('SW1')];
      await expect(service.openManual(a, [a, b, c], rules(), 'u1'))
        .resolves.toEqual({ odooTicketId: 42, itemIds: [a.id, b.id, c.id], joined: false });
      const [alerts, clientId, teamId, tagIds, title, description] = unifi.createTicketForAlerts.mock.calls[0];
      expect(alerts.map((x: { alertId: string }) => x.alertId)).toEqual(['AP1', 'AP2', 'SW1']);
      expect(alerts[0].label).toBe('Dispositivo offline · Sede · AP1');
      expect([clientId, teamId, tagIds]).toEqual(['c1', 8, [2]]);
      expect(title).toBe('[UniFi] Acme: 3 alertas de red');
      expect(description).toBe('Sede · AP1 — AP1 offline\nSede · AP2 — AP2 offline\nSede · SW1 — SW1 offline');
      expect(ticketLog.record).toHaveBeenCalledWith(expect.objectContaining({
        odooTicketId: 42, source: 'NETWORK', trigger: 'MANUAL', userId: 'u1', clientId: 'c1', sourceRef: a.id,
      }));
    });

    it('ticket abierto hace 30 min → se suma con nota y no abre otro', async () => {
      unifi.findOpenTicketsForClient.mockResolvedValue([{ odooTicketId: 10, openedAt: new Date(NOW.getTime() - 30 * 60_000) }]);
      const a = item('AP1');
      await expect(service.openManual(a, [a], rules(), 'u1')).resolves.toEqual({ odooTicketId: 10, itemIds: [a.id], joined: true });
      expect(odoo.postSystemNote).toHaveBeenCalledWith(10, 'Se suma: Dispositivo offline — Sede · AP1');
      expect(unifi.linkAlertsToTicket).toHaveBeenCalledWith([expect.objectContaining({ alertId: 'AP1' })], 'c1', 10);
      expect(unifi.createTicketForAlerts).not.toHaveBeenCalled();
      expect(ticketLog.record).not.toHaveBeenCalled();
    });

    it('si falla la nota igual vincula la alerta', async () => {
      unifi.findOpenTicketsForClient.mockResolvedValue([{ odooTicketId: 10, openedAt: NOW }]);
      odoo.postSystemNote.mockRejectedValue(new Error('odoo down'));
      const a = item('AP1');
      await service.openManual(a, [a], rules(), 'u1');
      expect(unifi.linkAlertsToTicket).toHaveBeenCalled();
    });

    it('agrupación apagada → solo la alerta elegida, con los textos de su señal', async () => {
      const [a, b] = [item('AP1'), item('AP2')];
      await expect(service.openManual(a, [a, b], rules([{ signalKey: 'network.multiple_alerts', enabled: false }]), 'u1'))
        .resolves.toEqual({ odooTicketId: 42, itemIds: [a.id], joined: false });
      const [alerts, , , , title, description] = unifi.createTicketForAlerts.mock.calls[0];
      expect(alerts).toHaveLength(1);
      expect(title).toBe('[UniFi] Acme: Dispositivo offline');
      expect(description).toBe('Site: Sede\nDispositivo: AP1\nMensaje: AP1 offline');
    });

    it('el ticket agrupado usa los textos de la señal de agrupación', async () => {
      const [a, b] = [item('AP1'), item('AP2')];
      await service.openManual(a, [a, b], rules([{ signalKey: 'network.multiple_alerts', ticketTitle: 'Red {cliente}: {señal}' }]), 'u1');
      expect(unifi.createTicketForAlerts.mock.calls[0][4]).toBe('Red Acme: 2 alertas de red');
    });

    it('sin equipo de Odoo → 400 con label Red', async () => {
      const module = await Test.createTestingModule({
        providers: [
          NetworkTicketingService,
          { provide: UnifiAlertsService, useValue: unifi },
          { provide: MonitoringSettingsService, useValue: { get: jest.fn().mockResolvedValue({ source: 'NETWORK', helpdeskTeamId: null, tagIds: [] }) } },
          { provide: IntegrationConfigService, useValue: { getOdoo: jest.fn().mockResolvedValue({ supportHelpdeskTeamId: null }) } },
          { provide: OdooService, useValue: odoo },
          { provide: TicketLogService, useValue: ticketLog },
        ],
      }).compile();
      const a = item('AP1');
      await expect(module.get(NetworkTicketingService).openManual(a, [a], rules(), 'u1'))
        .rejects.toThrow('No hay equipo de Odoo configurado para Red');
    });
  });

  describe('runAuto', () => {
    it('un ticket por cliente y devuelve los ids tiqueteados', async () => {
      unifi.createTicketForAlerts.mockResolvedValueOnce({ odooTicketId: 1 }).mockResolvedValueOnce({ odooTicketId: 2 });
      const items = [item('AP1'), item('AP2'), item('X1', { clientId: 'c2', clientName: 'Beta' })];
      await expect(service.runAuto(items, [], rules(), NOW)).resolves.toEqual(items.map((i) => i.id));
      expect(unifi.createTicketForAlerts).toHaveBeenCalledTimes(2);
      expect(ticketLog.record).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'AUTO', userId: null }));
    });

    it('si falla el primer cliente, el segundo igual se abre', async () => {
      unifi.createTicketForAlerts.mockRejectedValueOnce(new Error('odoo down')).mockResolvedValueOnce({ odooTicketId: 2 });
      const b = item('X1', { clientId: 'c2' });
      await expect(service.runAuto([item('AP1'), b], [], rules(), NOW)).resolves.toEqual([b.id]);
    });

    it('las recuperadas solo se suman a un ticket en ventana', async () => {
      const wan = item('WAN', { signalKey: 'network.wan_down' });
      await expect(service.runAuto([], [wan], rules(), NOW)).resolves.toEqual([]);
      unifi.findOpenTicketsForClient.mockResolvedValue([{ odooTicketId: 10, openedAt: NOW }]);
      await expect(service.runAuto([], [wan], rules(), NOW)).resolves.toEqual([wan.id]);
      expect(unifi.linkAlertsToTicket).toHaveBeenCalledWith([expect.objectContaining({ alertId: 'WAN' })], 'c1', 10);
    });
  });
});
