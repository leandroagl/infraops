import { MonitoringItem, MonitoringSeverity, MonitoringSource, PrtgItemDetail } from '../../core/models/monitoring.models';
import { MonitoringFilters, computeKpis, filterItems, formatAge, groupByClient, sourceClass, sourceCounts } from './monitoring-view.utils';

let seq = 0;
function mk(o: Partial<MonitoringItem> = {}): MonitoringItem {
  seq++;
  return {
    id: `i${seq}`, source: 'BACKUP', signalKey: 'backup.failed', provider: 'Veeam',
    severity: 'CRIT', clientId: 'c1', clientName: 'Acme', title: 'Titulo', subtitle: 'Sub',
    count: 1, since: '2026-12-01T00:00:00Z', odooTicketId: null,
    detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: '' },
    ...o,
  };
}
const sev = (s: MonitoringSeverity, o: Partial<MonitoringItem> = {}) => mk({ severity: s, ...o });
const base: MonitoringFilters = { mode: 'all', sources: ['BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG'], onlyNoTicket: false, severity: null, query: '' };
const ids = (xs: MonitoringItem[]) => xs.map(x => x.id);

describe('filterItems', () => {
  const crit = sev('CRIT'), warn = sev('WARN'), up = sev('UPCOMING'), ok = sev('OK');
  const all = [crit, warn, up, ok];

  it('modo active excluye UPCOMING y OK', () => {
    expect(ids(filterItems(all, { ...base, mode: 'active' }))).toEqual([crit.id, warn.id]);
  });
  it('modo upcoming solo UPCOMING', () => {
    expect(ids(filterItems(all, { ...base, mode: 'upcoming' }))).toEqual([up.id]);
  });
  it('modo all devuelve todo', () => {
    expect(filterItems(all, base).length).toBe(4);
  });
  it('filtra por fuentes', () => {
    const n = mk({ source: 'NETWORK' });
    expect(ids(filterItems([crit, n], { ...base, sources: ['NETWORK'] }))).toEqual([n.id]);
  });
  it('onlyNoTicket deja solo activos sin ticket', () => {
    const withTicket = sev('CRIT', { odooTicketId: 5 });
    expect(ids(filterItems([crit, withTicket, warn, up, ok], { ...base, onlyNoTicket: true }))).toEqual([crit.id, warn.id]);
  });
  it('severity CRIT', () => {
    expect(ids(filterItems(all, { ...base, severity: 'CRIT' }))).toEqual([crit.id]);
  });
  it('query busca en clientName/title/subtitle/provider sin mayúsculas', () => {
    const a = mk({ clientName: 'Zeta SA' }), b = mk({ title: 'Disco ZETA' }),
      c = mk({ subtitle: 'zeta x' }), d = mk({ provider: 'ZetaBackup' }), e = mk();
    expect(ids(filterItems([a, b, c, d, e], { ...base, query: 'zEtA' }))).toEqual([a.id, b.id, c.id, d.id]);
  });
});

describe('groupByClient', () => {
  it('clave clientId o name:clientName', () => {
    const g = groupByClient([mk({ clientId: 'c1' }), mk({ clientId: null, clientName: 'X' })]);
    expect(g.map(x => x.key).sort()).toEqual(['c1', 'name:X']);
  });
  it('ordena grupos por peor severidad, luego cantidad, luego since más viejo', () => {
    const warnA = sev('WARN', { clientId: 'A', clientName: 'A' });
    const crit1 = sev('CRIT', { clientId: 'B', clientName: 'B', since: '2026-12-05T00:00:00Z' });
    const crit2a = sev('CRIT', { clientId: 'C', clientName: 'C', since: '2026-12-06T00:00:00Z' });
    const crit2b = sev('WARN', { clientId: 'C', clientName: 'C', since: '2026-12-07T00:00:00Z' });
    const critOld = sev('CRIT', { clientId: 'D', clientName: 'D', since: '2026-11-01T00:00:00Z' });
    const g = groupByClient([warnA, crit1, crit2a, crit2b, critOld]);
    expect(g.map(x => x.key)).toEqual(['C', 'D', 'B', 'A']);
  });
  it('ítems dentro del grupo ordenados igual y resumen del grupo', () => {
    const w = sev('WARN', { since: '2026-12-01T00:00:00Z' });
    const c2 = sev('CRIT', { source: 'NETWORK', since: '2026-12-03T00:00:00Z', odooTicketId: 9 });
    const c1 = sev('CRIT', { since: '2026-12-02T00:00:00Z' });
    const [g] = groupByClient([w, c2, c1]);
    expect(ids(g.items)).toEqual([c1.id, c2.id, w.id]);
    expect(g.worst).toBe('CRIT');
    expect(g.clientName).toBe('Acme');
    expect(g.sources).toEqual(['BACKUP', 'NETWORK']);
    expect(g.noTicketCount).toBe(2);
  });
});

describe('computeKpis', () => {
  it('cuenta solo CRIT/WARN de fuentes elegidas, clientes, sin ticket, próximos y oldest', () => {
    const items = [
      sev('CRIT', { clientId: 'a', clientName: 'a', since: '2026-12-03T00:00:00Z' }),
      sev('CRIT', { clientId: 'a', clientName: 'a', since: '2026-12-02T00:00:00Z', odooTicketId: 1 }),
      sev('WARN', { clientId: 'b', clientName: 'b', since: '2026-12-04T00:00:00Z' }),
      sev('CRIT', { source: 'NETWORK', clientId: 'z', clientName: 'z', since: '2026-01-01T00:00:00Z' }),
      sev('UPCOMING', { clientId: 'c', clientName: 'c' }),
    ];
    const k = computeKpis(items, ['BACKUP', 'EXPIRATION']);
    expect(k.crit).toBe(2);
    expect(k.critClients).toBe(1);
    expect(k.warn).toBe(1);
    expect(k.warnClients).toBe(1);
    expect(k.noTicket).toBe(2);
    expect(k.oldest?.id).toBe(items[1].id);
  });
  it('no expone KPIs de próximos ni clientes OK', () => {
    const k = computeKpis([sev('UPCOMING'), sev('OK')], ['BACKUP']);
    expect(Object.keys(k).sort()).toEqual(['crit', 'critClients', 'noTicket', 'oldest', 'warn', 'warnClients']);
  });
  it('oldest null sin activos', () => {
    expect(computeKpis([sev('OK')], ['BACKUP']).oldest).toBeNull();
  });
});

describe('sourceCounts', () => {
  it('cuenta por fuente según modo y query', () => {
    const items = [
      sev('CRIT'), sev('WARN', { clientName: 'Foo' }),
      sev('CRIT', { source: 'NETWORK' }), sev('UPCOMING', { source: 'EXPIRATION' }), sev('OK'),
    ];
    const exp = (b: number, n: number, e: number): Record<MonitoringSource, number> => ({ BACKUP: b, NETWORK: n, EXPIRATION: e, PRTG: 0 });
    expect(sourceCounts(items, 'active', '')).toEqual(exp(2, 1, 0));
    expect(sourceCounts(items, 'upcoming', '')).toEqual(exp(0, 0, 1));
    expect(sourceCounts(items, 'all', '')).toEqual(exp(3, 1, 1));
    expect(sourceCounts(items, 'active', 'foo')).toEqual(exp(1, 0, 0));
  });
});

describe('sourceClass', () => {
  it('mapea cada fuente a su clase', () => {
    expect(sourceClass('BACKUP')).toBe('src--bkp');
    expect(sourceClass('NETWORK')).toBe('src--net');
    expect(sourceClass('EXPIRATION')).toBe('src--exp');
    expect(sourceClass('PRTG')).toBe('src--prtg');
  });
});

describe('formatAge', () => {
  const now = new Date('2026-12-08T12:00:00Z').getTime();
  it('formatea minutos, horas y días', () => {
    expect(formatAge('2026-12-08T11:40:00Z', now)).toBe('20m');
    expect(formatAge('2026-12-07T21:00:00Z', now)).toBe('15h');
    expect(formatAge('2026-12-05T12:00:00Z', now)).toBe('3d');
  });
  it('devuelve "—" sin fecha', () => {
    expect(formatAge(null, now)).toBe('—');
  });
});

const prtgDetail = (state: PrtgItemDetail['state']): PrtgItemDetail => ({
  kind: 'PRTG', level: 'sensor', probeObjid: 1, probeName: 'P', deviceObjid: 2, deviceName: 'SW', sensorObjid: 3,
  sensorName: 'Ping', group: null, message: 'down', lastValue: null, prtgUrl: null, acknowledged: false, muted: false,
  absorbed: [], absorbedItemIds: [], state, recoveredAt: null,
});
const prtgItem = (severity: MonitoringSeverity, state: PrtgItemDetail['state'], o: Partial<MonitoringItem> = {}): MonitoringItem =>
  mk({ source: 'PRTG', provider: 'PRTG', severity, detail: prtgDetail(state), ...o });

describe('PRTG', () => {
  const active = prtgItem('CRIT', 'ACTIVE', { odooTicketId: null });
  const recovered = prtgItem('OK', 'RECOVERED', { odooTicketId: 77 });

  it('los recuperados con ticket abierto se ven en modo Activos', () => {
    expect(ids(filterItems([active, recovered], { ...base, mode: 'active' }))).toEqual([active.id, recovered.id]);
  });
  it('los recuperados no cuentan en Críticos, Adv., Sin ticket ni Más antiguo', () => {
    const old = prtgItem('OK', 'RECOVERED', { since: '2020-01-01T00:00:00Z' });
    const k = computeKpis([active, old, recovered], ['PRTG']);
    expect(k.crit).toBe(1);
    expect(k.warn).toBe(0);
    expect(k.noTicket).toBe(1);
    expect(k.oldest?.id).toBe(active.id);
  });
  it('TICKET_CLOSED, silenciados y reconocidos no cuentan en los KPIs pero siguen en la lista', () => {
    const old = '2020-01-01T00:00:00Z';
    const closedOld = prtgItem('CRIT', 'TICKET_CLOSED', { since: old });
    const muted = mk({ source: 'PRTG', provider: 'PRTG', severity: 'CRIT', since: old, detail: { ...prtgDetail('ACTIVE'), muted: true } });
    const acked = mk({ source: 'PRTG', provider: 'PRTG', severity: 'WARN', since: old, detail: { ...prtgDetail('ACTIVE'), acknowledged: true } });
    const all = [active, closedOld, muted, acked];
    const k = computeKpis(all, ['PRTG']);
    expect(k.crit).toBe(1);
    expect(k.critClients).toBe(1);
    expect(k.warn).toBe(0);
    expect(k.noTicket).toBe(1);
    expect(k.oldest?.id).toBe(active.id);
    expect(filterItems(all, { ...base, mode: 'active' }).length).toBe(4);
  });
  it('un ítem sin cliente (clientId null) se agrupa como "Sin cliente"', () => {
    const a = prtgItem('CRIT', 'ACTIVE', { clientId: null, clientName: 'Sin cliente' });
    const b = prtgItem('WARN', 'ACTIVE', { clientId: null, clientName: 'Sin cliente' });
    const groups = groupByClient([a, b]);
    expect(groups.length).toBe(1);
    expect(groups[0].clientName).toBe('Sin cliente');
    expect(groups[0].sources).toEqual(['PRTG']);
  });
});
