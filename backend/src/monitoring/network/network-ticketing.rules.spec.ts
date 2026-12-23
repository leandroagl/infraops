import type { MonitoringItemDto } from '../dto/monitoring-item.dto';
import {
  groupTicketDetail, joinNote, NETWORK_JOIN_WINDOW_MS, networkTicketLabel, planClientTickets,
} from './network-ticketing.rules';

const NOW = new Date('2026-12-23T12:00:00Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

function item(id: string, over: Partial<MonitoringItemDto> = {}): MonitoringItemDto {
  return {
    id: `NETWORK:${id}`,
    source: 'NETWORK',
    signalKey: 'network.device_offline',
    provider: 'UniFi',
    severity: 'WARN',
    clientId: 'c1',
    clientName: 'Acme',
    title: 'Dispositivo offline',
    subtitle: `Sede · ${id}`,
    count: 1,
    since: null,
    odooTicketId: null,
    detail: {
      kind: 'NETWORK', siteId: 's1', siteName: 'Sede', deviceName: id, deviceModel: '', alertType: 'device_offline',
      message: `El dispositivo "${id}" está offline`, ongoing: true, closedTicketId: null,
    },
    ...over,
  };
}

const plan = (over: Partial<Parameters<typeof planClientTickets>[0]> = {}) =>
  planClientTickets({ toOpen: [], toJoinOnly: [], openTickets: [], groupingEnabled: true, now: NOW, ...over });

describe('planClientTickets', () => {
  it('ventana de 2 h', () => {
    expect(NETWORK_JOIN_WINDOW_MS).toBe(2 * 60 * 60_000);
  });

  it('ticket abierto hace 1 h: se suman todas (las que abren y las que solo se suman)', () => {
    const a = item('AP1');
    const b = item('WAN');
    expect(plan({ toOpen: [a], toJoinOnly: [b], openTickets: [{ odooTicketId: 10, openedAt: minutesAgo(60) }] }))
      .toEqual([{ kind: 'join', odooTicketId: 10, items: [a, b] }]);
  });

  it('ticket abierto hace 3 h: no se suma; 2 alertas → un ticket agrupado y las solo-sumables se descartan', () => {
    const a = item('AP1');
    const b = item('AP2');
    expect(plan({
      toOpen: [a, b], toJoinOnly: [item('WAN')], openTickets: [{ odooTicketId: 10, openedAt: minutesAgo(180) }],
    })).toEqual([{ kind: 'group', items: [a, b] }]);
  });

  it('dos tickets abiertos en ventana: se suma al más reciente', () => {
    const [p] = plan({
      toOpen: [item('AP1')],
      openTickets: [{ odooTicketId: 10, openedAt: minutesAgo(90) }, { odooTicketId: 11, openedAt: minutesAgo(30) }],
    });
    expect(p).toMatchObject({ kind: 'join', odooTicketId: 11 });
  });

  it('una sola alerta sin ticket → individual', () => {
    const a = item('AP1');
    expect(plan({ toOpen: [a] })).toEqual([{ kind: 'single', item: a }]);
  });

  it('solo alertas que se suman y sin ticket en ventana → nada', () => {
    expect(plan({ toJoinOnly: [item('WAN')] })).toEqual([]);
  });

  it('agrupación apagada: un ticket por alerta, nunca se suma', () => {
    const a = item('AP1');
    const b = item('AP2');
    expect(plan({
      toOpen: [a, b], toJoinOnly: [item('WAN')], groupingEnabled: false,
      openTickets: [{ odooTicketId: 10, openedAt: minutesAgo(10) }],
    })).toEqual([{ kind: 'single', item: a }, { kind: 'single', item: b }]);
  });
});

describe('textos', () => {
  it('detalle del ticket agrupado: una línea por alerta', () => {
    expect(groupTicketDetail([item('AP1'), item('AP2')]))
      .toBe('Sede · AP1 — El dispositivo "AP1" está offline\nSede · AP2 — El dispositivo "AP2" está offline');
  });

  it('nota de "se suma"', () => {
    expect(joinNote(item('AP1'))).toBe('Se suma: Dispositivo offline — Sede · AP1');
  });

  it('etiqueta del vínculo', () => {
    expect(networkTicketLabel(item('AP1'))).toBe('Dispositivo offline · Sede · AP1');
  });
});
