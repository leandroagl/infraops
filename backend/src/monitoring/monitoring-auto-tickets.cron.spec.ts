import { MonitoringAutoTicketsCron } from './monitoring-auto-tickets.cron';
import { MONITORING_AUTO_TICKET_SCHEDULES } from './monitoring-schedules';
import type { MonitoringItemDto } from './dto/monitoring-item.dto';
import type { MonitoringItemFirstSeen } from './entities/monitoring-item-first-seen.entity';

const since = new Date('2026-12-05T00:00:00Z');
const before = new Date('2026-12-01T00:00:00Z');
const after = new Date('2026-12-07T00:00:00Z');

const item = (id: string, over: Partial<MonitoringItemDto> = {}) =>
  ({ id, source: 'BACKUP', signalKey: 'backup.failed', severity: 'CRIT', odooTicketId: null, clientId: 'c1', ...over }) as MonitoringItemDto;
const fs = (itemId: string, windowStartAt: Date | null, autoTicketedAt: Date | null = null) =>
  ({ itemId, firstSeenAt: after, autoTicketedAt, windowStartAt });

describe('MonitoringAutoTicketsCron', () => {
  let monitoring: { readActiveItems: jest.Mock; openTicketForItem: jest.Mock };
  let firstSeen: { sync: jest.Mock; markTicketed: jest.Mock };
  let rule: jest.Mock;
  let networkTicketing: { runAuto: jest.Mock };
  let lifecycle: { sync: jest.Mock };
  let cron: MonitoringAutoTicketsCron;

  let unreadableClientIds: string[] = [];
  const setup = (items: MonitoringItemDto[], seen: MonitoringItemFirstSeen[]) => {
    monitoring.readActiveItems.mockResolvedValue({
      items, rules: {}, unreadableClientIds, ticketRuleFor: (i: MonitoringItemDto) => rule(i.signalKey),
    });
    firstSeen.sync.mockResolvedValue(new Map(seen.map((s) => [s.itemId, s])));
  };

  beforeEach(() => {
    unreadableClientIds = [];
    monitoring = { readActiveItems: jest.fn(), openTicketForItem: jest.fn().mockResolvedValue({ odooTicketId: 9 }) };
    firstSeen = { sync: jest.fn(), markTicketed: jest.fn().mockResolvedValue(undefined) };
    rule = jest.fn().mockReturnValue({ autoTicket: true, autoTicketSince: null });
    networkTicketing = { runAuto: jest.fn().mockResolvedValue([]) };
    lifecycle = { sync: jest.fn().mockResolvedValue(undefined) };
    cron = new MonitoringAutoTicketsCron(monitoring as never, firstSeen as never, networkTicketing as never, lifecycle as never);
  });

  it('abre ticket de un ítem elegible y lo marca', async () => {
    setup([item('BACKUP:1')], [fs('BACKUP:1', before)]);
    await cron.runBackups();
    expect(monitoring.readActiveItems).toHaveBeenCalledWith('BACKUP');
    expect(monitoring.openTicketForItem).toHaveBeenCalledTimes(1);
    // El cron abre como AUTO (sin usuario) para el registro de tickets.
    expect(monitoring.openTicketForItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'BACKUP:1' }), expect.anything(), undefined, { trigger: 'AUTO' },
    );
    expect(firstSeen.markTicketed).toHaveBeenCalledWith('BACKUP:1', expect.any(Date));
  });

  it('pasa BACKUP:<clientId>: como prefijo a conservar por cada cliente ilegible', async () => {
    unreadableClientIds = ['c1', 'c2'];
    setup([item('BACKUP:1')], [fs('BACKUP:1', before)]);
    await cron.runBackups();
    expect(firstSeen.sync).toHaveBeenCalledWith('BACKUP', ['BACKUP:1'], expect.any(Date), ['BACKUP:c1:', 'BACKUP:c2:']);
  });

  it('runNetwork lee la fuente NETWORK', async () => {
    setup([], []);
    await cron.runNetwork();
    expect(monitoring.readActiveItems).toHaveBeenCalledWith('NETWORK');
  });

  it('no abre con autoTicket false', async () => {
    rule.mockReturnValue({ autoTicket: false, autoTicketSince: null });
    setup([item('BACKUP:1')], [fs('BACKUP:1', before)]);
    await cron.runBackups();
    expect(monitoring.openTicketForItem).not.toHaveBeenCalled();
  });

  it('un ítem OK ni abre ni se registra en first-seen', async () => {
    setup([item('BACKUP:ok', { severity: 'OK' }), item('BACKUP:1')], [fs('BACKUP:1', before)]);
    await cron.runBackups();
    expect(firstSeen.sync).toHaveBeenCalledWith('BACKUP', ['BACKUP:1'], expect.any(Date), []);
    expect(monitoring.openTicketForItem).toHaveBeenCalledTimes(1);
  });

  it('no abre si el ítem ya tiene ticket', async () => {
    setup([item('BACKUP:1', { odooTicketId: 5 })], [fs('BACKUP:1', before)]);
    await cron.runBackups();
    expect(monitoring.openTicketForItem).not.toHaveBeenCalled();
  });

  it('con since y windowStartAt null (visto en el primer sync) no abre', async () => {
    rule.mockReturnValue({ autoTicket: true, autoTicketSince: since });
    setup([item('BACKUP:1')], [fs('BACKUP:1', null)]);
    await cron.runBackups();
    expect(monitoring.openTicketForItem).not.toHaveBeenCalled();
  });

  it('con since y windowStartAt anterior a since no abre (backlog)', async () => {
    rule.mockReturnValue({ autoTicket: true, autoTicketSince: since });
    setup([item('BACKUP:1')], [fs('BACKUP:1', before)]);
    await cron.runBackups();
    expect(monitoring.openTicketForItem).not.toHaveBeenCalled();
  });

  it('con since y windowStartAt >= since abre', async () => {
    rule.mockReturnValue({ autoTicket: true, autoTicketSince: since });
    setup([item('BACKUP:1')], [fs('BACKUP:1', after)]);
    await cron.runBackups();
    expect(monitoring.openTicketForItem).toHaveBeenCalledTimes(1);
  });

  it('since null abre sin importar la ventana', async () => {
    setup([item('BACKUP:1')], [fs('BACKUP:1', null)]);
    await cron.runBackups();
    expect(monitoring.openTicketForItem).toHaveBeenCalledTimes(1);
  });

  it('autoTicketedAt ya seteado no abre', async () => {
    setup([item('BACKUP:1')], [fs('BACKUP:1', before, before)]);
    await cron.runBackups();
    expect(monitoring.openTicketForItem).not.toHaveBeenCalled();
  });

  it('si falla el primer ítem, procesa el segundo y no marca el primero', async () => {
    monitoring.openTicketForItem.mockRejectedValueOnce(new Error('odoo down')).mockResolvedValueOnce({ odooTicketId: 2 });
    setup([item('BACKUP:1'), item('BACKUP:2')], [fs('BACKUP:1', before), fs('BACKUP:2', before)]);
    await cron.runBackups();
    expect(monitoring.openTicketForItem).toHaveBeenCalledTimes(2);
    expect(firstSeen.markTicketed).toHaveBeenCalledTimes(1);
    expect(firstSeen.markTicketed).toHaveBeenCalledWith('BACKUP:2', expect.any(Date));
  });

  describe('EXPIRATION', () => {
    const exp = (id: string) => item(id, { source: 'EXPIRATION', signalKey: 'expiration.expired' });

    it('runExpirations lee EXPIRATION y abre ticket de un ítem elegible', async () => {
      rule.mockReturnValue({ autoTicket: true, autoTicketSince: since });
      setup([exp('EXPIRATION:domain:d1:2026-12-20')], [fs('EXPIRATION:domain:d1:2026-12-20', after)]);
      await cron.runExpirations();
      expect(monitoring.readActiveItems).toHaveBeenCalledWith('EXPIRATION');
      expect(firstSeen.sync).toHaveBeenCalledWith(
        'EXPIRATION', ['EXPIRATION:domain:d1:2026-12-20'], expect.any(Date), [],
      );
      expect(monitoring.openTicketForItem).toHaveBeenCalledTimes(1);
    });

    it('primera corrida (windowStartAt null) no abre tickets', async () => {
      rule.mockReturnValue({ autoTicket: true, autoTicketSince: since });
      setup([exp('EXPIRATION:domain:d1:2026-12-20')], [fs('EXPIRATION:domain:d1:2026-12-20', null)]);
      await cron.runExpirations();
      expect(monitoring.openTicketForItem).not.toHaveBeenCalled();
    });

    it('no abre ticket si ticketRuleFor da autoTicket false (tipo apagado o sin equipo)', async () => {
      rule.mockReturnValue({ autoTicket: false, autoTicketSince: null });
      setup([exp('EXPIRATION:domain:d1:2026-12-20')], [fs('EXPIRATION:domain:d1:2026-12-20', after)]);
      await cron.runExpirations();
      expect(monitoring.openTicketForItem).not.toHaveBeenCalled();
    });

    it('ítem que entró antes de autoTicketSince no se ticketea', async () => {
      rule.mockReturnValue({ autoTicket: true, autoTicketSince: since });
      setup([exp('EXPIRATION:domain:d1:2026-12-20')], [fs('EXPIRATION:domain:d1:2026-12-20', before)]);
      await cron.runExpirations();
      expect(monitoring.openTicketForItem).not.toHaveBeenCalled();
    });
  });

  it('si falla la lectura no llama a sync ni propaga', async () => {
    monitoring.readActiveItems.mockRejectedValue(new Error('veeam caído'));
    await expect(cron.runBackups()).resolves.toBeUndefined();
    expect(firstSeen.sync).not.toHaveBeenCalled();
  });

  describe('Red', () => {
    const net = (id: string, ongoing: boolean, over: Partial<MonitoringItemDto> = {}) =>
      item(id, {
        source: 'NETWORK', signalKey: 'network.device_offline', title: `t-${id}`, since: new Date().toISOString(),
        detail: { kind: 'NETWORK', ongoing } as MonitoringItemDto['detail'], ...over,
      });
    // first-seen de una corrida anterior / de esta corrida (firstSeenAt = now del sync)
    const seenBefore = (itemId: string) => ({ itemId, firstSeenAt: before, autoTicketedAt: null, windowStartAt: before });
    const seenNow = (itemId: string) => {
      const row = { itemId, firstSeenAt: new Date(), autoTicketedAt: null, windowStartAt: before };
      firstSeen.sync.mockImplementation(async (_s: string, _ids: string[], now: Date) => {
        row.firstSeenAt = now;
        return new Map([[itemId, row]]);
      });
    };

    it('horarios: cada 10 min L–V 9–18 para Red, Backups 7:30 y Vencimientos 8:00', () => {
      expect(MONITORING_AUTO_TICKET_SCHEDULES).toEqual({
        BACKUP: { cron: '30 7 * * *', label: 'diario 07:30' },
        NETWORK: { cron: '*/10 9-17 * * 1-5', label: 'cada 10 min L–V 9–18' },
        EXPIRATION: { cron: '0 8 * * *', label: 'diario 08:00' },
      });
    });

    it('una alerta en curso vista por primera vez en esta corrida no se tiquetea (anti-reinicio)', async () => {
      monitoring.readActiveItems.mockResolvedValue({ items: [net('NETWORK:a1', true)], rules: {}, unreadableClientIds: [], ticketRuleFor: () => rule() });
      seenNow('NETWORK:a1');
      await cron.runNetwork();
      expect(networkTicketing.runAuto).toHaveBeenCalledWith([], [], {}, expect.any(Date));
    });

    it('una alerta en curso de una corrida anterior se tiquetea y se marca', async () => {
      const a = net('NETWORK:a1', true);
      setup([a], [seenBefore('NETWORK:a1') as never]);
      networkTicketing.runAuto.mockResolvedValue(['NETWORK:a1']);
      await cron.runNetwork();
      expect(networkTicketing.runAuto).toHaveBeenCalledWith([a], [], {}, expect.any(Date));
      expect(firstSeen.markTicketed).toHaveBeenCalledWith('NETWORK:a1', expect.any(Date));
      expect(monitoring.openTicketForItem).not.toHaveBeenCalled();
    });

    it('una WAN recuperada reciente solo puede sumarse; una recuperada hace más de 2 h ni eso', async () => {
      const fresh = net('NETWORK:w1', false, { signalKey: 'network.wan_down' });
      const old = net('NETWORK:w2', false, { signalKey: 'network.wan_down', since: new Date(Date.now() - 3 * 3600_000).toISOString() });
      setup([fresh, old], [seenBefore('NETWORK:w1') as never, seenBefore('NETWORK:w2') as never]);
      await cron.runNetwork();
      expect(networkTicketing.runAuto).toHaveBeenCalledWith([], [fresh], {}, expect.any(Date));
    });

    it('una alerta cuyo ticket se cerró en Odoo no se reabre sola (ni se suma)', async () => {
      const closed = net('NETWORK:a1', true, { detail: { kind: 'NETWORK', ongoing: true, closedTicketId: 77 } as MonitoringItemDto['detail'] });
      const closedWan = net('NETWORK:w1', false, { detail: { kind: 'NETWORK', ongoing: false, closedTicketId: 78 } as MonitoringItemDto['detail'] });
      setup([closed, closedWan], [seenBefore('NETWORK:a1') as never, seenBefore('NETWORK:w1') as never]);
      await cron.runNetwork();
      expect(networkTicketing.runAuto).toHaveBeenCalledWith([], [], {}, expect.any(Date));
    });

    it('hosts ilegibles: conserva su first-seen y su ciclo de vida', async () => {
      monitoring.readActiveItems.mockResolvedValue({
        items: [], rules: {}, unreadableClientIds: [], unreadableNetworkHosts: ['host-X'], ticketRuleFor: () => rule(),
      });
      firstSeen.sync.mockResolvedValue(new Map());
      await cron.runNetwork();
      expect(firstSeen.sync).toHaveBeenCalledWith('NETWORK', [], expect.any(Date), ['NETWORK:host-X:']);
      expect(lifecycle.sync).toHaveBeenCalledWith([], expect.any(Date), ['host-X']);
    });

    it('respeta autoTicket de la señal', async () => {
      rule.mockReturnValue({ autoTicket: false, autoTicketSince: null });
      setup([net('NETWORK:a1', true)], [seenBefore('NETWORK:a1') as never]);
      await cron.runNetwork();
      expect(networkTicketing.runAuto).toHaveBeenCalledWith([], [], {}, expect.any(Date));
    });

    it('sincroniza el ciclo de vida con las alertas activas antes de tiquetear', async () => {
      const order: string[] = [];
      lifecycle.sync.mockImplementation(async () => { order.push('sync'); });
      networkTicketing.runAuto.mockImplementation(async () => { order.push('run'); return []; });
      setup([net('NETWORK:a1', true), net('NETWORK:ok', false, { severity: 'OK' })], [seenBefore('NETWORK:a1') as never]);
      await cron.runNetwork();
      expect(lifecycle.sync).toHaveBeenCalledWith([{ alertId: 'a1', ongoing: true, title: 't-NETWORK:a1' }], expect.any(Date), []);
      expect(order).toEqual(['sync', 'run']);
    });

    it('si falla el ciclo de vida igual tiquetea', async () => {
      lifecycle.sync.mockRejectedValue(new Error('db'));
      setup([net('NETWORK:a1', true)], [seenBefore('NETWORK:a1') as never]);
      await cron.runNetwork();
      expect(networkTicketing.runAuto).toHaveBeenCalled();
    });

    it('si la corrida anterior sigue en vuelo, la nueva no lee la fuente', async () => {
      let release!: () => void;
      monitoring.readActiveItems.mockReturnValue(new Promise((r) => { release = () => r({ items: [], rules: {}, unreadableClientIds: [], ticketRuleFor: rule }); }));
      firstSeen.sync.mockResolvedValue(new Map());
      const first = cron.runNetwork();
      await cron.runNetwork();
      expect(monitoring.readActiveItems).toHaveBeenCalledTimes(1);
      release();
      await first;
    });
  });
});
