import { MonitoringAutoTicketsCron } from './monitoring-auto-tickets.cron';
import type { MonitoringItemDto } from './dto/monitoring-item.dto';
import type { MonitoringItemFirstSeen } from './entities/monitoring-item-first-seen.entity';

const since = new Date('2026-12-05T00:00:00Z');
const before = new Date('2026-12-01T00:00:00Z');
const after = new Date('2026-12-07T00:00:00Z');

const item = (id: string, over: Partial<MonitoringItemDto> = {}) =>
  ({ id, source: 'BACKUP', signalKey: 'backup.failed', severity: 'CRIT', odooTicketId: null, clientId: 'c1', ...over }) as MonitoringItemDto;
const fs = (itemId: string, windowStartAt: Date | null, autoTicketedAt: Date | null = null) =>
  ({ itemId, firstSeenAt: after, autoTicketedAt, windowStartAt }) as MonitoringItemFirstSeen;

describe('MonitoringAutoTicketsCron', () => {
  let monitoring: { readActiveItems: jest.Mock; openTicketForItem: jest.Mock };
  let firstSeen: { sync: jest.Mock; markTicketed: jest.Mock };
  let rule: jest.Mock;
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
    cron = new MonitoringAutoTicketsCron(monitoring as never, firstSeen as never);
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
});
