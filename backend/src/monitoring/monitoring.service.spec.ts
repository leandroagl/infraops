import {
  BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { MonitoringService } from './monitoring.service';
import * as backupBuilder from './builders/backup-items.builder';
import * as networkBuilder from './builders/network-items.builder';
import * as expirationBuilder from './builders/expiration-items.builder';
import type { MonitoringItemDto } from './dto/monitoring-item.dto';
import { EffectiveMonitoringRules } from './monitoring-signal-rules.service';
import type { MonitoringSignalRule } from './entities/monitoring-signal-rule.entity';
import type { MonitoringTicket } from './entities/monitoring-ticket.entity';
import type { PrtgItemDetail } from './dto/monitoring-item.dto';
import { PrtgSnapshotStore } from './prtg/prtg-snapshot.store';

const textRule = (signalKey: string, over: Partial<MonitoringSignalRule>): MonitoringSignalRule =>
  ({ signalKey, enabled: true, autoTicket: false, autoTicketSince: null, ticketTitle: null, ticketDescription: null, ...over }) as MonitoringSignalRule;

function item(id: string, source: MonitoringItemDto['source']): MonitoringItemDto {
  return {
    id, source, signalKey: 'k', provider: 'p', severity: 'CRIT', clientId: 'c1', clientName: 'C',
    title: 't', subtitle: 's', count: 1, since: null, odooTicketId: null,
    detail: { kind: 'NETWORK', siteId: '', siteName: '', deviceName: '', deviceModel: '', alertType: '', message: '', ongoing: true, closedTicketId: null },
  };
}

describe('MonitoringService', () => {
  let backups: { getAllClientStatuses: jest.Mock };
  let alerts: { getAlerts: jest.Mock; getAlertsRead?: jest.Mock; createTicketForAlerts?: jest.Mock };
  let sites: { findEnabled: jest.Mock };
  let expirations: { getExpirationsWithTickets: jest.Mock; createTicketForItem?: jest.Mock };
  let integrationConfig: { getOdoo: jest.Mock };
  let tickets: { attachOpenTickets: jest.Mock; findOpen: jest.Mock; save: jest.Mock };
  let clientRepo: { find: jest.Mock };
  let settings: { get: jest.Mock };
  let odoo: { createDeviationTicket: jest.Mock };
  let signalRules: { getEffective: jest.Mock };
  let expirationSettings: { getAll: jest.Mock };
  let ticketLog: { record: jest.Mock };
  let prtgStore: PrtgSnapshotStore;
  let prtgTicketing: { openManual: jest.Mock };
  let firstSeen: { findByIds: jest.Mock };
  let prtgMutes: { mute: jest.Mock };
  let networkTicketing: { openManual: jest.Mock };
  let service: MonitoringService;

  beforeEach(() => {
    backups = { getAllClientStatuses: jest.fn().mockResolvedValue([]) };
    alerts = { getAlerts: jest.fn().mockResolvedValue([]) };
    alerts.getAlertsRead = jest.fn(async () => ({ alerts: await alerts.getAlerts(), unreadableHostIds: [] }));
    sites = { findEnabled: jest.fn().mockResolvedValue([]) };
    expirations = { getExpirationsWithTickets: jest.fn().mockResolvedValue([]) };
    integrationConfig = { getOdoo: jest.fn().mockResolvedValue({ supportHelpdeskTeamId: 3 }) };
    tickets = {
      attachOpenTickets: jest.fn().mockImplementation(async (items) => items),
      findOpen: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockResolvedValue({}),
    };
    settings = { get: jest.fn().mockResolvedValue({ source: 'BACKUP', helpdeskTeamId: null, tagIds: [] }) };
    odoo = { createDeviationTicket: jest.fn().mockResolvedValue(555) };
    signalRules = { getEffective: jest.fn().mockResolvedValue(new EffectiveMonitoringRules([], [])) };
    expirationSettings = {
      getAll: jest.fn().mockResolvedValue(['asset_warranty', 'certificate', 'domain', 'software'].map((type) => ({
        type, enabled: false, helpdeskTeamId: null, daysAhead: 15, tagIds: [], taskName: null,
        ticketDescription: null, timesheetDescription: null, defaultTimeMinutes: null, autoTicketSince: null,
      }))),
    };
    alerts.createTicketForAlerts = jest.fn().mockResolvedValue({ odooTicketId: 777 });
    expirations.createTicketForItem = jest.fn().mockResolvedValue(888);
    clientRepo = { find: jest.fn().mockResolvedValue([{ id: 'c1', infradocId: 7, isActive: true }]) };
    ticketLog = { record: jest.fn() };
    prtgStore = new PrtgSnapshotStore();
    prtgTicketing = { openManual: jest.fn().mockResolvedValue({ odooTicketId: 999 }) };
    firstSeen = { findByIds: jest.fn().mockResolvedValue([]) };
    prtgMutes = { mute: jest.fn().mockResolvedValue({}) };
    networkTicketing = { openManual: jest.fn().mockResolvedValue({ odooTicketId: 777, itemIds: ['NETWORK:a1'], joined: false }) };
    service = new MonitoringService(
      backups as never, alerts as never, sites as never, expirations as never,
      integrationConfig as never, tickets as never, clientRepo as never,
      settings as never, odoo as never, signalRules as never, expirationSettings as never,
      ticketLog as never, prtgStore, prtgTicketing as never, firstSeen as never, prtgMutes as never, networkTicketing as never,
    );
    jest.restoreAllMocks();
  });

  it('getSource(BACKUP) builds items and passes readOk true to attachOpenTickets', async () => {
    const built = [item('BACKUP:c1:ok', 'BACKUP')];
    jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue(built);
    const res = await service.getSource('BACKUP');
    expect(tickets.attachOpenTickets).toHaveBeenCalledWith(built, true, new Set());
    expect(res).toMatchObject({ source: 'BACKUP', ok: true, error: null, items: built });
  });

  it('getSource(BACKUP) passes the unreadable (no_data/disconnected, monitored) clientIds', async () => {
    const st = (clientId: string, status: string, monitored?: boolean) =>
      ({ clientId, clientName: clientId, status, jobs: [], monitored }) as never;
    backups.getAllClientStatuses.mockResolvedValue([
      st('c1', 'ok'), st('c2', 'disconnected'), st('c3', 'no_data'), st('c4', 'disconnected', false),
    ]);
    jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue([]);
    await service.getSource('BACKUP');
    expect(tickets.attachOpenTickets).toHaveBeenCalledWith([], true, new Set(['c2', 'c3']));
  });

  describe('carga en dos etapas de BACKUP', () => {
    const st = (clientId: string, extra: Record<string, unknown> = {}) =>
      ({ clientId, clientName: clientId, status: 'ok', jobs: [], ...extra }) as never;

    it('getBackupSnapshot arma ítems solo con snapshots reales, sin resolver tickets, y lista los clientes a leer', async () => {
      Object.assign(backups, {
        getLastSnapshot: jest.fn().mockResolvedValue([st('c1', { isSnapshot: true }), st('c2', { status: 'disconnected' })]),
        getMonitoredClientIds: jest.fn().mockResolvedValue(['c1', 'c2', 'c3']),
      });
      clientRepo.find.mockResolvedValue([{ id: 'c1' }, { id: 'c2' }]); // c3 inactivo
      const built = [{ ...item('BACKUP:c1:ok', 'BACKUP'), clientId: 'c1' }];
      const spy = jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue(built);

      const res = await service.getBackupSnapshot();

      expect(spy.mock.calls[0][0].map((s) => s.clientId)).toEqual(['c1']);
      expect(tickets.attachOpenTickets).toHaveBeenCalledWith(built, false);
      expect(res).toMatchObject({ source: 'BACKUP', ok: true, items: built, pendingClientIds: ['c1', 'c2'] });
    });

    it('getBackupClient lee un cliente y solo resuelve tickets de ese cliente', async () => {
      Object.assign(backups, { getMonitoredClientStatus: jest.fn().mockResolvedValue(st('c1', { status: 'disconnected' })) });
      const built = [{ ...item('BACKUP:c1:backup.no_data', 'BACKUP'), clientId: 'c1' }];
      jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue(built);

      const res = await service.getBackupClient('c1');

      expect(tickets.attachOpenTickets).toHaveBeenCalledWith(built, true, new Set(['c1']), 'c1');
      expect(res).toMatchObject({ source: 'BACKUP', ok: true, items: built });
    });

    it('getBackupClient con error devuelve ok:false sin tocar tickets', async () => {
      Object.assign(backups, { getMonitoredClientStatus: jest.fn().mockRejectedValue(new Error('Config not found')) });
      const res = await service.getBackupClient('c9');
      expect(res).toMatchObject({ ok: false, error: 'Config not found', items: [] });
      expect(tickets.attachOpenTickets).not.toHaveBeenCalled();
    });
  });

  it('BACKUP read failure returns ok:false without touching tickets', async () => {
    backups.getAllClientStatuses.mockRejectedValue(new Error('veeam caído'));
    const res = await service.getSource('BACKUP');
    expect(res).toMatchObject({ source: 'BACKUP', ok: false, error: 'veeam caído', items: [] });
    expect(tickets.attachOpenTickets).not.toHaveBeenCalled();
  });

  it('NETWORK failure does not propagate', async () => {
    alerts.getAlerts.mockRejectedValue(new Error('sin api key'));
    const res = await service.getSource('NETWORK');
    expect(res).toMatchObject({ source: 'NETWORK', ok: false, error: 'sin api key', items: [] });
    expect(tickets.attachOpenTickets).not.toHaveBeenCalled();
  });

  it('EXPIRATION failure does not propagate', async () => {
    expirations.getExpirationsWithTickets.mockRejectedValue(new Error('infradoc sin respuesta'));
    const res = await service.getSource('EXPIRATION');
    expect(res).toMatchObject({ source: 'EXPIRATION', ok: false, error: 'infradoc sin respuesta', items: [] });
  });

  it('readExpirations usa daysAhead de cada tipo (ExpirationSettingsService) como umbral', async () => {
    const all = await expirationSettings.getAll();
    expirationSettings.getAll.mockResolvedValue(
      all.map((s: { type: string }) => (s.type === 'domain' ? { ...s, daysAhead: 45 } : s)),
    );
    clientRepo.find.mockResolvedValue([{ id: 'c1', infradocId: 7 }]);
    const spy = jest.spyOn(expirationBuilder, 'buildExpirationItems').mockReturnValue([]);
    await service.getSource('EXPIRATION');
    expect(expirations.getExpirationsWithTickets).toHaveBeenCalledWith(45);
    const [, thresholds, map] = spy.mock.calls[0];
    expect(thresholds.domain).toBe(45);
    expect(thresholds.certificate).toBe(15);
    expect(thresholds.asset_warranty).toBe(15);
    expect(thresholds.software).toBe(15);
    expect(map.get(7)).toBe('c1');
  });

  it('readExpirations lee InfraDoc hasta el mayor umbral configurado si supera los 45 días', async () => {
    const all = await expirationSettings.getAll();
    expirationSettings.getAll.mockResolvedValue(
      all.map((s: { type: string }) => (s.type === 'software' ? { ...s, daysAhead: 90 } : s)),
    );
    jest.spyOn(expirationBuilder, 'buildExpirationItems').mockReturnValue([]);
    await service.getSource('EXPIRATION');
    expect(expirations.getExpirationsWithTickets).toHaveBeenCalledWith(90);
  });

  describe('clientes archivados o no vinculados', () => {
    const withClient = (id: string, source: MonitoringItemDto['source'], clientId: string | null) =>
      ({ ...item(id, source), clientId });

    it('getSource(BACKUP) descarta ítems de clientes inactivos', async () => {
      jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue([
        withClient('BACKUP:c1:ok', 'BACKUP', 'c1'), withClient('BACKUP:c2:ok', 'BACKUP', 'c2'),
      ]);
      const res = await service.getSource('BACKUP');
      expect(res.items.map((i) => i.id)).toEqual(['BACKUP:c1:ok']);
    });

    it('getSource(NETWORK) descarta ítems de clientes inactivos', async () => {
      jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue([
        withClient('NETWORK:a1', 'NETWORK', 'c1'), withClient('NETWORK:a2', 'NETWORK', 'c2'),
      ]);
      const res = await service.getSource('NETWORK');
      expect(res.items.map((i) => i.id)).toEqual(['NETWORK:a1']);
    });

    it('getSource(EXPIRATION) descarta ítems sin cliente vinculado o inactivo', async () => {
      jest.spyOn(expirationBuilder, 'buildExpirationItems').mockReturnValue([
        withClient('EXPIRATION:domain:1:2027-01-01', 'EXPIRATION', 'c1'),
        withClient('EXPIRATION:domain:2:2027-01-01', 'EXPIRATION', null),
      ]);
      const res = await service.getSource('EXPIRATION');
      expect(res.items.map((i) => i.id)).toEqual(['EXPIRATION:domain:1:2027-01-01']);
    });

    it('solo consulta clientes activos', async () => {
      await service.getSource('EXPIRATION');
      for (const [arg] of clientRepo.find.mock.calls) expect(arg.where.isActive).toBe(true);
    });
  });

  it('NETWORK builds items from alerts and enabled sites', async () => {
    const built = [item('NETWORK:a1', 'NETWORK')];
    const spy = jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue(built);
    const res = await service.getSource('NETWORK');
    expect(spy).toHaveBeenCalled();
    expect(res.items).toEqual(built);
  });

  describe('getItem', () => {
    it('finds the item in its source by id prefix', async () => {
      const built = [item('NETWORK:a1', 'NETWORK')];
      jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue(built);
      await expect(service.getItem('NETWORK:a1')).resolves.toEqual(built[0]);
    });

    it('NotFound when the item is not present', async () => {
      jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue([]);
      await expect(service.getItem('NETWORK:zz')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('NotFound for an unknown prefix', async () => {
      await expect(service.getItem('FOO:1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('ServiceUnavailable when the source read failed', async () => {
      alerts.getAlerts.mockRejectedValue(new Error('boom'));
      await expect(service.getItem('NETWORK:a1')).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    describe('búsqueda acotada (no relee toda la fuente)', () => {
      it('BACKUP lee en vivo solo el cliente del id, no todos los Veeam', async () => {
        Object.assign(backups, {
          getMonitoredClientStatus: jest.fn().mockResolvedValue({ clientId: 'c1', clientName: 'c1', status: 'ok', jobs: [] }),
        });
        const built = [item('BACKUP:c1:veeam.failed', 'BACKUP')];
        jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue(built);
        await expect(service.getItem('BACKUP:c1:veeam.failed')).resolves.toEqual(built[0]);
        expect((backups as never as { getMonitoredClientStatus: jest.Mock }).getMonitoredClientStatus)
          .toHaveBeenCalledWith('c1');
        expect(backups.getAllClientStatuses).not.toHaveBeenCalled();
      });

      it('BACKUP: si falla la lectura del cliente → ServiceUnavailable', async () => {
        Object.assign(backups, { getMonitoredClientStatus: jest.fn().mockRejectedValue(new Error('veeam caído')) });
        await expect(service.getItem('BACKUP:c1:veeam.failed')).rejects.toBeInstanceOf(ServiceUnavailableException);
      });

      it('NETWORK reusa la última lectura si tiene menos de 2 min', async () => {
        const built = [item('NETWORK:a1', 'NETWORK')];
        jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue(built);
        await service.getSource('NETWORK');
        await expect(service.getItem('NETWORK:a1')).resolves.toEqual(built[0]);
        expect(alerts.getAlerts).toHaveBeenCalledTimes(1);
      });

      it('NETWORK relee en vivo si la última lectura tiene 2 min o más', async () => {
        const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
        jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue([item('NETWORK:a1', 'NETWORK')]);
        await service.getSource('NETWORK');
        now.mockReturnValue(1_000_000 + 120_000);
        await service.getItem('NETWORK:a1');
        expect(alerts.getAlerts).toHaveBeenCalledTimes(2);
      });

      it('NETWORK: una lectura fallida no se reusa', async () => {
        alerts.getAlerts.mockRejectedValueOnce(new Error('boom'));
        await service.getSource('NETWORK');
        jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue([item('NETWORK:a1', 'NETWORK')]);
        await expect(service.getItem('NETWORK:a1')).resolves.toMatchObject({ id: 'NETWORK:a1' });
        expect(alerts.getAlerts).toHaveBeenCalledTimes(2);
      });

      it('NETWORK: si el ítem no está en la lectura reciente, relee en vivo antes de dar 404', async () => {
        const spy = jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue([]);
        await service.getSource('NETWORK');
        spy.mockReturnValue([item('NETWORK:a1', 'NETWORK')]);
        await expect(service.getItem('NETWORK:a1')).resolves.toMatchObject({ id: 'NETWORK:a1' });
        expect(alerts.getAlerts).toHaveBeenCalledTimes(2);
      });
    });
  });
  describe('readActiveItems', () => {
    it('NETWORK informa los hosts de UniFi que no se pudieron leer', async () => {
      alerts.getAlertsRead = jest.fn().mockResolvedValue({ alerts: [], unreadableHostIds: ['host-X'] });
      expect((await service.readActiveItems('NETWORK')).unreadableNetworkHosts).toEqual(['host-X']);
    });

    it('devuelve solo ítems de clientes activos y las reglas usadas, leyendo en vivo', async () => {
      const built = [item('BACKUP:c1:backup.failed', 'BACKUP'), { ...item('BACKUP:c9:backup.failed', 'BACKUP'), clientId: 'c9' }];
      const spy = jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue(built);
      const res = await service.readActiveItems('BACKUP');
      expect(res.items.map((i) => i.id)).toEqual(['BACKUP:c1:backup.failed']);
      expect(res.rules).toBeInstanceOf(EffectiveMonitoringRules);
      expect(spy).toHaveBeenCalledWith([], expect.any(Function));
    });

    it('BACKUP devuelve unreadableClientIds (disconnected/no_data); NETWORK []', async () => {
      backups.getAllClientStatuses.mockResolvedValue([
        { clientId: 'c1', status: 'disconnected', monitored: true },
        { clientId: 'c2', status: 'no_data', monitored: true },
        { clientId: 'c3', status: 'ok', monitored: true },
        { clientId: 'c4', status: 'no_data', monitored: false },
      ]);
      jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue([]);
      expect((await service.readActiveItems('BACKUP')).unreadableClientIds).toEqual(['c1', 'c2']);
      expect((await service.readActiveItems('NETWORK')).unreadableClientIds).toEqual([]);
    });

    it('rechaza si la lectura falla', async () => {
      alerts.getAlerts.mockRejectedValue(new Error('boom'));
      await expect(service.readActiveItems('NETWORK')).rejects.toThrow('boom');
    });

    it('ticketRuleFor de BACKUP/NETWORK resuelve por signalKey contra las reglas', async () => {
      const since = new Date('2026-12-01T00:00:00Z');
      signalRules.getEffective.mockResolvedValue(new EffectiveMonitoringRules(
        [textRule('backup.failed', { autoTicket: true, autoTicketSince: since })], [],
      ));
      jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue([]);
      const res = await service.readActiveItems('BACKUP');
      const backupItem = { ...item('BACKUP:c1:backup.failed', 'BACKUP'), signalKey: 'backup.failed' };
      expect(res.ticketRuleFor(backupItem)).toMatchObject({ autoTicket: true, autoTicketSince: since });
    });

    describe('ticketRuleFor de EXPIRATION', () => {
      const domainSince = new Date('2026-12-10T00:00:00Z');
      const expItem = (type: string, signalKey = 'expiration.expired'): MonitoringItemDto => ({
        ...item(`EXPIRATION:${type}:x:2026-12-20`, 'EXPIRATION'), signalKey,
        detail: { kind: 'EXPIRATION', type, itemName: 'x', expireDate: '2026-12-20', daysUntil: -1, thresholdDays: 15 },
      } as MonitoringItemDto);

      beforeEach(async () => {
        const all = await expirationSettings.getAll();
        expirationSettings.getAll.mockResolvedValue(all.map((s: { type: string }) => {
          if (s.type === 'domain') return { ...s, enabled: true, helpdeskTeamId: 9, autoTicketSince: domainSince };
          if (s.type === 'certificate') return { ...s, enabled: true, helpdeskTeamId: null, autoTicketSince: domainSince };
          return s;
        }));
        jest.spyOn(expirationBuilder, 'buildExpirationItems').mockReturnValue([]);
      });

      it('resuelve por detail.type: un vencido de domain usa la config de domain', async () => {
        const res = await service.readActiveItems('EXPIRATION');
        expect(res.ticketRuleFor(expItem('domain'))).toEqual({ autoTicket: true, autoTicketSince: domainSince });
      });

      it('tipo enabled sin equipo → autoTicket false', async () => {
        const res = await service.readActiveItems('EXPIRATION');
        expect(res.ticketRuleFor(expItem('certificate')).autoTicket).toBe(false);
      });

      it('vencido de tipo apagado → autoTicket false aunque otro tipo esté activo', async () => {
        const res = await service.readActiveItems('EXPIRATION');
        expect(res.ticketRuleFor(expItem('software')).autoTicket).toBe(false);
      });
    });
  });

  describe('createTicket', () => {
    const backupItem = (over: Partial<MonitoringItemDto> = {}): MonitoringItemDto => ({
      ...item('BACKUP:c1:veeam.failed', 'BACKUP'),
      title: 'Jobs fallidos',
      clientName: 'Acme',
      detail: {
        kind: 'BACKUP',
        jobs: [
          { jobId: 'j1', jobName: 'Job A', lastResult: 'Failed', lastMessage: 'sin espacio' },
          { jobId: 'j2', jobName: 'Job B', lastResult: 'Success', lastMessage: null },
        ] as never,
        affectedJobIds: ['j1'],
        lastReadAt: 'x',
        sources: [],
      },
      ...over,
    });
    type Lookup = { lookupItem: (id: string) => Promise<{ item: MonitoringItemDto }> };
    const lookup = () => jest.spyOn(service as unknown as Lookup, 'lookupItem');
    const mockItem = (it: MonitoringItemDto) => lookup().mockResolvedValue({ item: it });

    it('409 when item already has odooTicketId; Odoo not called', async () => {
      mockItem(backupItem({ odooTicketId: 9 }));
      await expect(service.createTicket('BACKUP:c1:veeam.failed', 'user-1')).rejects.toBeInstanceOf(ConflictException);
      expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    });

    it('404 propagates from getItem', async () => {
      lookup().mockRejectedValue(new NotFoundException('x'));
      await expect(service.createTicket('NETWORK:zz', 'user-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each(['OK', 'UPCOMING'] as const)('400 for %s items', async (severity) => {
      mockItem(backupItem({ severity }));
      await expect(service.createTicket('BACKUP:c1:ok', 'user-1')).rejects.toThrow('Solo se abren tickets de ítems activos');
      expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    });

    it('400 when clientId is null', async () => {
      mockItem(backupItem({ clientId: null }));
      await expect(service.createTicket('BACKUP:c1:veeam.failed', 'user-1')).rejects.toThrow(
        'El cliente no está vinculado en InfraOps',
      );
      expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    });

    it('400 when no team resolves (backup)', async () => {
      mockItem(backupItem());
      integrationConfig.getOdoo.mockResolvedValue({ supportHelpdeskTeamId: null });
      await expect(service.createTicket('BACKUP:c1:veeam.failed', 'user-1')).rejects.toThrow(
        'No hay equipo de Odoo configurado para Backups',
      );
      expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    });

    it('BACKUP uses route team and tags, lists affected jobs, saves the row', async () => {
      mockItem(backupItem());
      settings.get.mockResolvedValue({ source: 'BACKUP', helpdeskTeamId: 12, tagIds: [4, 5] });
      await expect(service.createTicket('BACKUP:c1:veeam.failed', 'user-1')).resolves.toEqual({ odooTicketId: 555, itemIds: ['BACKUP:c1:veeam.failed'], joined: false });
      expect(odoo.createDeviationTicket).toHaveBeenCalledWith(
        'c1', 12, [4, 5], '[Backup] Acme: Jobs fallidos', 'Job A — Failed — sin espacio',
      );
      expect(tickets.save).toHaveBeenCalledWith('BACKUP:c1:veeam.failed', 'c1', 555);
    });

    it('BACKUP registra el ticket manual con el título enviado a Odoo y el ítem como referencia', async () => {
      mockItem(backupItem());
      await service.createTicket('BACKUP:c1:veeam.failed', 'user-1');
      expect(ticketLog.record).toHaveBeenCalledWith({
        odooTicketId: 555,
        source: 'BACKUP',
        trigger: 'MANUAL',
        userId: 'user-1',
        clientId: 'c1',
        title: '[Backup] Acme: Jobs fallidos',
        sourceRef: 'BACKUP:c1:veeam.failed',
      });
    });

    it('openTicketForItem del cron registra AUTO sin usuario', async () => {
      await service.openTicketForItem(backupItem(), new EffectiveMonitoringRules([], []), undefined, { trigger: 'AUTO' });
      expect(ticketLog.record).toHaveBeenCalledWith(expect.objectContaining({ source: 'BACKUP', trigger: 'AUTO', userId: null }));
    });

    it('BACKUP con doble apertura (23505) no registra el ticket', async () => {
      mockItem(backupItem());
      tickets.save.mockRejectedValue({ code: '23505' });
      await expect(service.createTicket('BACKUP:c1:veeam.failed', 'user-1')).rejects.toBeInstanceOf(ConflictException);
      expect(ticketLog.record).not.toHaveBeenCalled();
    });

    it('BACKUP no_data item gets a meaningful description', async () => {
      mockItem(backupItem({
        signalKey: 'backup.no_data',
        detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: 'x', sources: [] },
      }));
      await service.createTicket('BACKUP:c1:backup.no_data', 'user-1');
      expect(odoo.createDeviationTicket).toHaveBeenCalledWith(
        'c1', 3, [], expect.any(String),
        'No se pudo leer el estado de backups del cliente (sin conexión con el servidor de backup)',
      );
    });

    it('BACKUP falls back to Support team without tags when no route', async () => {
      mockItem(backupItem());
      await service.createTicket('BACKUP:c1:veeam.failed', 'user-1');
      expect(odoo.createDeviationTicket).toHaveBeenCalledWith('c1', 3, [], expect.any(String), expect.any(String));
    });

    it('BACKUP 409 when an open row exists (before calling Odoo)', async () => {
      mockItem(backupItem());
      tickets.findOpen.mockResolvedValue({ odooTicketId: 1 });
      await expect(service.createTicket('BACKUP:c1:veeam.failed', 'user-1')).rejects.toBeInstanceOf(ConflictException);
      expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    });

    it('BACKUP maps unique violation 23505 on save to 409', async () => {
      mockItem(backupItem());
      tickets.save.mockRejectedValue({ code: '23505' });
      await expect(service.createTicket('BACKUP:c1:veeam.failed', 'user-1')).rejects.toBeInstanceOf(ConflictException);
    });

    it('BACKUP rethrows other save errors', async () => {
      mockItem(backupItem());
      tickets.save.mockRejectedValue(new Error('db down'));
      await expect(service.createTicket('BACKUP:c1:veeam.failed', 'user-1')).rejects.toThrow('db down');
    });

    const netItem = (over: Partial<MonitoringItemDto> = {}): MonitoringItemDto => ({
      ...item('NETWORK:a1', 'NETWORK'),
      signalKey: 'network.wan_down',
      clientName: 'Acme',
      title: 'WAN caída',
      detail: { kind: 'NETWORK', siteId: 's1', siteName: 'Sede', deviceName: 'UDM', deviceModel: '', alertType: 'wan_down', message: 'WAN down', ongoing: true, closedTicketId: null },
      ...over,
    });

    it('NETWORK delega en NetworkTicketing con las alertas activas del cliente sin ticket', async () => {
      const dto = (alertId: string, over: Record<string, unknown> = {}) => ({
        alertId, siteId: 's1', siteName: 'Sede', clientId: 'c1', clientName: 'Acme', severity: 'high', type: 'device_offline',
        message: 'm', deviceName: alertId, deviceModel: '', hostId: 'h', lastSeen: 'x', odooTicketId: null,
        closedTicketId: null, ongoing: true, ...over,
      });
      alerts.getAlerts.mockResolvedValue([
        dto('a1'), dto('a2'), dto('a3', { odooTicketId: 50 }), dto('b1', { clientId: 'c2' }),
        dto('w1', { type: 'wan_down', ongoing: false }),
      ]);
      clientRepo.find.mockResolvedValue([{ id: 'c1', isActive: true }, { id: 'c2', isActive: true }]);
      await expect(service.createTicket('NETWORK:a1', 'user-1'))
        .resolves.toEqual({ odooTicketId: 777, itemIds: ['NETWORK:a1'], joined: false });
      const [it, clientItems, , userId] = networkTicketing.openManual.mock.calls[0];
      expect(it.id).toBe('NETWORK:a1');
      expect(clientItems.map((i: MonitoringItemDto) => i.id)).toEqual(['NETWORK:a1', 'NETWORK:a2']);
      expect(userId).toBe('user-1');
    });

    it('NETWORK: la alerta elegida entra aunque ya esté recuperada', async () => {
      alerts.getAlerts.mockResolvedValue([
        { alertId: 'w1', siteId: 's1', siteName: 'Sede', clientId: 'c1', clientName: 'Acme', severity: 'critical', type: 'wan_down',
          message: 'm', deviceName: 'WAN', deviceModel: '', hostId: 'h', lastSeen: 'x', odooTicketId: null, closedTicketId: null, ongoing: false },
      ]);
      await service.createTicket('NETWORK:w1', 'user-1');
      expect(networkTicketing.openManual.mock.calls[0][1].map((i: MonitoringItemDto) => i.id)).toEqual(['NETWORK:w1']);
    });

    it('NETWORK con ticket ya abierto da 409 sin llamar a NetworkTicketing', async () => {
      mockItem(netItem({ odooTicketId: 50 }));
      await expect(service.createTicket('NETWORK:a1', 'user-1')).rejects.toBeInstanceOf(ConflictException);
      expect(networkTicketing.openManual).not.toHaveBeenCalled();
    });

    it('openTicketForItem(NETWORK) automático se rechaza: los abre la corrida de Red', async () => {
      await expect(service.openTicketForItem(netItem(), new EffectiveMonitoringRules([], []), undefined, { trigger: 'AUTO' }))
        .rejects.toThrow('Los tickets automáticos de Red los abre su corrida');
    });

    it('BACKUP renders the default title and the rule texts when set', async () => {
      mockItem(backupItem({ signalKey: 'backup.failed', title: 'Backup fallido' }));
      await service.createTicket('BACKUP:c1:backup.failed', 'user-1');
      expect(odoo.createDeviationTicket).toHaveBeenLastCalledWith(
        'c1', 3, [], '[Backup] Acme: Backup fallido', 'Job A — Failed — sin espacio',
      );
      signalRules.getEffective.mockResolvedValue(new EffectiveMonitoringRules(
        [textRule('backup.failed', { ticketTitle: '{cliente} - {señal}', ticketDescription: 'Revisar:\n{detalle}' })], [],
      ));
      await service.createTicket('BACKUP:c1:backup.failed', 'user-1');
      expect(odoo.createDeviationTicket).toHaveBeenLastCalledWith(
        'c1', 3, [], 'Acme - Backup fallido', 'Revisar:\nJob A — Failed — sin espacio',
      );
    });

    it('descripción personalizada sin {detalle} igual incluye el detalle al final', async () => {
      mockItem(backupItem({ signalKey: 'backup.failed', title: 'Backup fallido' }));
      signalRules.getEffective.mockResolvedValue(new EffectiveMonitoringRules(
        [textRule('backup.failed', { ticketDescription: 'Revisar con urgencia' })], [],
      ));
      await service.createTicket('BACKUP:c1:backup.failed', 'user-1');
      expect(odoo.createDeviationTicket).toHaveBeenLastCalledWith(
        'c1', 3, [], expect.any(String), 'Revisar con urgencia\n\nJob A — Failed — sin espacio',
      );
    });

    it('EXPIRATION re-reads the InfraDoc item and calls createTicketForItem', async () => {
      const exp = {
        ...item('EXPIRATION:domain:d1:2026-12-20', 'EXPIRATION'),
        detail: { kind: 'EXPIRATION', type: 'domain', itemName: 'a.com', expireDate: '2026-12-20', daysUntil: 5, thresholdDays: 15 },
      } as MonitoringItemDto;
      mockItem(exp);
      const raw = { sourceId: 'd1', type: 'domain', clientId: 1, clientName: 'C', itemName: 'a.com', expireDate: '2026-12-20', daysUntil: 5 };
      expirations.getExpirationsWithTickets.mockResolvedValue([{ ...raw, sourceId: 'other' }, raw]);
      await expect(service.createTicket('EXPIRATION:domain:d1:2026-12-20', 'user-1')).resolves.toEqual({ odooTicketId: 888, itemIds: ['EXPIRATION:domain:d1:2026-12-20'], joined: false });
      expect(expirations.createTicketForItem).toHaveBeenCalledWith(raw, { trigger: 'MANUAL', userId: 'user-1' });
    });

    it('EXPIRATION lee InfraDoc una sola vez (valida y arma el ticket con la misma lectura)', async () => {
      const raw = { sourceId: 'd1', type: 'domain', clientId: 7, clientName: 'C', itemName: 'a.com', expireDate: '2026-12-20', daysUntil: -1 };
      expirations.getExpirationsWithTickets.mockResolvedValue([raw]);
      await expect(service.createTicket('EXPIRATION:domain:d1:2026-12-20', 'user-1')).resolves.toEqual({ odooTicketId: 888, itemIds: ['EXPIRATION:domain:d1:2026-12-20'], joined: false });
      expect(expirations.getExpirationsWithTickets).toHaveBeenCalledTimes(1);
      expect(expirations.createTicketForItem).toHaveBeenCalledWith(raw, { trigger: 'MANUAL', userId: 'user-1' });
    });
  });

  describe('PRTG', () => {
    const READ_AT = new Date('2026-12-20T12:00:00Z');

    function prtgItem(id: string, clientId: string | null, over: Partial<MonitoringItemDto> = {}): MonitoringItemDto {
      return {
        id, source: 'PRTG', signalKey: 'prtg.sensor_down', provider: 'PRTG', severity: 'CRIT', clientId,
        clientName: clientId ? 'C' : 'Sin cliente', title: 'Ping · SRV01', subtitle: 'Timeout', count: 1, since: null,
        odooTicketId: null,
        detail: {
          kind: 'PRTG', level: 'sensor', probeObjid: 100, probeName: 'Probe A', deviceObjid: 10, deviceName: 'SRV01',
          sensorObjid: 1, sensorName: 'Ping', group: 'G', message: 'Timeout', lastValue: null, prtgUrl: null,
          acknowledged: false, muted: false, absorbed: [], absorbedItemIds: [], state: 'ACTIVE', recoveredAt: null,
        },
        ...over,
      };
    }

    function openRow(itemId: string, odooTicketId: number, over: Partial<MonitoringTicket> = {}): MonitoringTicket {
      return {
        id: `row-${itemId}`, itemId, clientId: 'c1', odooTicketId, createdAt: READ_AT, resolvedAt: null, recoveredAt: null,
        label: {
          clientName: 'C', probeName: 'Probe A', deviceName: 'SRV02', sensorName: 'Disco', message: 'Lleno',
          signalKey: 'prtg.sensor_warning', level: 'sensor', absorbedItemIds: [], probeObjid: 100, deviceObjid: 11,
        },
        ...over,
      };
    }

    beforeEach(() => {
      Object.assign(tickets, { findOpenByPrefix: jest.fn().mockResolvedValue([]) });
      clientRepo.find.mockResolvedValue([{ id: 'c1' }]);
    });

    it('(10) getSource(PRTG) sirve la foto + recuperados desde filas abiertas, sin pegarle a PRTG', async () => {
      const active = prtgItem('PRTG:c1:sensor:1', 'c1');
      const noClient = prtgItem('PRTG:none:sensor:3', null);
      const inactive = prtgItem('PRTG:c9:sensor:4', 'c9');
      prtgStore.set([active, noClient, inactive], READ_AT);
      const recoveredAt = new Date('2026-12-20T11:50:00Z');
      (tickets as unknown as { findOpenByPrefix: jest.Mock }).findOpenByPrefix.mockResolvedValue([
        openRow(active.id, 70),
        openRow('PRTG:c1:sensor:2', 71, { recoveredAt }),
        openRow(`PRTG:c1:group:${READ_AT.getTime()}`, 72, { recoveredAt, label: { ...openRow('x', 0).label!, level: 'group' } }),
      ]);

      const res = await service.getSource('PRTG');

      expect(res).toMatchObject({
        source: 'PRTG', status: 'ok', ok: true, error: null, readAt: READ_AT.toISOString(), failingSince: null,
      });
      expect(res.items.map((i) => i.id)).toEqual(['PRTG:c1:sensor:1', 'PRTG:c1:sensor:2']);
      expect(res.items[0].odooTicketId).toBe(70);
      expect(res.items[1]).toMatchObject({
        severity: 'OK', clientId: 'c1', clientName: 'C', odooTicketId: 71, signalKey: 'prtg.sensor_warning',
        title: 'Disco · SRV02', subtitle: 'Lleno',
        detail: { kind: 'PRTG', state: 'RECOVERED', recoveredAt: recoveredAt.toISOString(), sensorObjid: 2, level: 'sensor' },
      });
      expect(backups.getAllClientStatuses).not.toHaveBeenCalled();
    });

    it('getSource(PRTG) con PRTG caído devuelve ok:false con failingSince y la última foto', async () => {
      prtgStore.set([prtgItem('PRTG:c1:sensor:1', 'c1')], READ_AT);
      prtgStore.fail('No se pudo conectar con PRTG', new Date('2026-12-20T12:01:00Z'));

      const res = await service.getSource('PRTG');

      expect(res).toMatchObject({
        status: 'down', ok: false, error: 'No se pudo conectar con PRTG', failingSince: '2026-12-20T12:01:00.000Z',
        readAt: READ_AT.toISOString(),
      });
      expect(res.items).toHaveLength(1);
    });

    it('getSource(PRTG) antes de la primera lectura → status pending, sin readAt ni failingSince', async () => {
      const res = await service.getSource('PRTG');
      expect(res).toMatchObject({ status: 'pending', ok: false, readAt: null, failingSince: null, items: [] });
    });

    it('getSource(PRTG) sin configurar → status idle, sin readAt ni failingSince', async () => {
      prtgStore.idle('PRTG no está configurado');
      const res = await service.getSource('PRTG');
      expect(res).toMatchObject({ status: 'idle', ok: false, readAt: null, failingSince: null, items: [] });
    });

    it('(11) ítem activo ya ticketeado (autoTicketedAt) y sin fila abierta → TICKET_CLOSED', async () => {
      const it1 = prtgItem('PRTG:c1:sensor:1', 'c1');
      const it2 = prtgItem('PRTG:c1:sensor:2', 'c1');
      prtgStore.set([it1, it2], READ_AT);
      firstSeen.findByIds.mockResolvedValue([
        { itemId: `${it1.id}#prtg.sensor_down`, firstSeenAt: READ_AT, autoTicketedAt: READ_AT, windowStartAt: null },
        { itemId: `${it2.id}#prtg.sensor_down`, firstSeenAt: READ_AT, autoTicketedAt: null, windowStartAt: null },
      ]);

      const res = await service.getSource('PRTG');

      expect(firstSeen.findByIds).toHaveBeenCalledWith([`${it1.id}#prtg.sensor_down`, `${it2.id}#prtg.sensor_down`]);
      expect((res.items[0].detail as PrtgItemDetail).state).toBe('TICKET_CLOSED');
      expect((res.items[1].detail as PrtgItemDetail).state).toBe('ACTIVE');
    });

    it('createTicket(PRTG) busca el ítem en la foto y delega en openManual', async () => {
      const it1 = prtgItem('PRTG:c1:sensor:1', 'c1');
      prtgStore.set([it1], READ_AT);
      await expect(service.createTicket(it1.id, 'user-1')).resolves.toEqual({ odooTicketId: 999, itemIds: [it1.id], joined: false });
      expect(prtgTicketing.openManual).toHaveBeenCalledWith(it1, expect.any(EffectiveMonitoringRules), 'user-1');
    });

    it('createTicket(PRTG): 404 si el ítem no está en la foto, 503 si no hay lectura', async () => {
      prtgStore.set([], READ_AT);
      await expect(service.createTicket('PRTG:c1:sensor:1', 'user-1')).rejects.toBeInstanceOf(NotFoundException);
      prtgStore.fail('caído', READ_AT);
      await expect(service.createTicket('PRTG:c1:sensor:1', 'user-1')).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(prtgTicketing.openManual).not.toHaveBeenCalled();
    });

    it('mutePrtgSensor guarda el silencio y lo refleja en la foto antes del próximo poll', async () => {
      prtgStore.set([prtgItem('PRTG:c1:sensor:1', 'c1')], READ_AT);
      await service.mutePrtgSensor({ sensorObjid: 1, sensorName: 'Ping', deviceName: 'SRV01', reason: 'ruido' }, 'user-1');
      expect(prtgMutes.mute).toHaveBeenCalledWith(1, 'Ping', 'SRV01', 'ruido', 'user-1');
      expect((prtgStore.get().items[0].detail as PrtgItemDetail).muted).toBe(true);
    });
  });
});
