import { PrtgTicketingService } from './prtg-ticketing.service';
import { EffectiveMonitoringRules } from '../monitoring-signal-rules.service';
import type { MonitoringSignalRule } from '../entities/monitoring-signal-rule.entity';
import type { MonitoringItemDto, PrtgItemDetail, PrtgTicketLabel } from '../dto/monitoring-item.dto';
import type { MonitoringTicket } from '../entities/monitoring-ticket.entity';
import type { MonitoringItemFirstSeen } from '../entities/monitoring-item-first-seen.entity';
import type { PrtgProbeClientInfo } from '../../prtg/prtg-probes.service';

const NOW = new Date('2026-12-20T12:00:00Z');
const minAgo = (m: number): Date => new Date(NOW.getTime() - m * 60_000);
const CLIENT = 'client-1';
const PROBE_A = 100;
const PROBE_B = 200;

function sensor(objid: number, over: Partial<PrtgItemDetail> = {}, itemOver: Partial<MonitoringItemDto> = {}): MonitoringItemDto {
  const detail: PrtgItemDetail = {
    kind: 'PRTG', level: 'sensor', probeObjid: PROBE_A, probeName: 'Probe A', deviceObjid: 10, deviceName: 'SRV01',
    sensorObjid: objid, sensorName: `Sensor ${objid}`, group: 'Grupo', message: 'Timeout', lastValue: '0 ms',
    prtgUrl: `https://prtg/sensor.htm?id=${objid}`, acknowledged: false, muted: false, absorbed: [], absorbedItemIds: [],
    state: 'ACTIVE', recoveredAt: null, ...over,
  };
  return {
    id: `PRTG:${CLIENT}:sensor:${objid}`, source: 'PRTG', signalKey: 'prtg.sensor_down', provider: 'PRTG',
    severity: 'CRIT', clientId: CLIENT, clientName: 'Atalaya', title: `Sensor ${objid} en Down`, subtitle: 'SRV01',
    count: 1, since: null, odooTicketId: null, detail, ...itemOver,
  };
}

function rule(signalKey: string, over: Partial<MonitoringSignalRule> = {}): MonitoringSignalRule {
  return {
    id: signalKey, signalKey, enabled: true, autoTicket: true, thresholdNumber: null, ticketTitle: null,
    ticketDescription: null, autoTicketSince: minAgo(120), ...over,
  } as MonitoringSignalRule;
}

const ALL_SIGNALS = ['prtg.sensor_down', 'prtg.sensor_warning', 'prtg.device_down', 'prtg.probe_disconnected', 'prtg.multiple_alerts'];
function rulesWith(over: Record<string, Partial<MonitoringSignalRule>> = {}): EffectiveMonitoringRules {
  return new EffectiveMonitoringRules(ALL_SIGNALS.map((k) => rule(k, over[k])), []);
}

function fsRow(itemId: string, firstSeenMinAgo: number, over: Partial<MonitoringItemFirstSeen> = {}): MonitoringItemFirstSeen {
  return { itemId, firstSeenAt: minAgo(firstSeenMinAgo), autoTicketedAt: null, windowStartAt: minAgo(firstSeenMinAgo + 1), ...over };
}

const key = (i: MonitoringItemDto): string => `${i.id}#${i.signalKey}`;

function labelFor(over: Partial<PrtgTicketLabel>): PrtgTicketLabel {
  return {
    clientName: 'Atalaya', probeName: 'Probe A', deviceName: 'SRV01', sensorName: null, message: '', signalKey: 'prtg.sensor_down',
    level: 'sensor', absorbedItemIds: [], probeObjid: PROBE_A, deviceObjid: 10, ...over,
  };
}

function openRow(itemId: string, odooTicketId: number, over: Partial<MonitoringTicket> = {}): MonitoringTicket {
  return {
    id: `row-${itemId}`, itemId, clientId: CLIENT, odooTicketId, createdAt: minAgo(30), resolvedAt: null, recoveredAt: null,
    label: labelFor({}), ...over,
  } as MonitoringTicket;
}

describe('PrtgTicketingService', () => {
  let service: PrtgTicketingService;
  let firstSeen: { sync: jest.Mock; markTicketed: jest.Mock };
  let tickets: { findOpen: jest.Mock; findOpenByPrefix: jest.Mock; saveCovering: jest.Mock };
  let probes: { clientByProbe: jest.Mock };
  let settings: { get: jest.Mock };
  let integrationConfig: { getOdoo: jest.Mock };
  let odoo: { createDeviationTicket: jest.Mock; postSystemNote: jest.Mock };
  let ticketLog: { record: jest.Mock };
  let fsMap: Map<string, MonitoringItemFirstSeen>;
  let probeMap: Map<number, PrtgProbeClientInfo>;
  let rows: MonitoringTicket[];

  beforeEach(() => {
    fsMap = new Map();
    probeMap = new Map([
      [PROBE_A, { clientId: CLIENT, autoTicket: true, autoTicketSince: minAgo(120) }],
      [PROBE_B, { clientId: CLIENT, autoTicket: true, autoTicketSince: minAgo(120) }],
    ]);
    rows = [];
    firstSeen = { sync: jest.fn(async () => fsMap), markTicketed: jest.fn(async () => undefined) };
    tickets = {
      findOpen: jest.fn(async (id: string) => rows.find((r) => r.itemId === id) ?? null),
      findOpenByPrefix: jest.fn(async () => rows),
      saveCovering: jest.fn(async () => ({})),
    };
    probes = { clientByProbe: jest.fn(async () => probeMap) };
    settings = { get: jest.fn(async () => ({ source: 'PRTG', helpdeskTeamId: 7, tagIds: [3] })) };
    integrationConfig = { getOdoo: jest.fn(async () => ({ supportHelpdeskTeamId: 1 })) };
    let next = 500;
    odoo = { createDeviationTicket: jest.fn(async () => next++), postSystemNote: jest.fn(async () => undefined) };
    ticketLog = { record: jest.fn() };
    service = new PrtgTicketingService(
      firstSeen as never, tickets as never, probes as never, settings as never, integrationConfig as never,
      odoo as never, ticketLog as never,
    );
  });

  function seen(item: MonitoringItemDto, minutesAgo: number, over: Partial<MonitoringItemFirstSeen> = {}): MonitoringItemDto {
    fsMap.set(key(item), fsRow(key(item), minutesAgo, over));
    return item;
  }

  it('sincroniza first-seen con claves item#señal', async () => {
    const s = seen(sensor(1), 5);
    await service.openTickets([s], rulesWith(), NOW);
    expect(firstSeen.sync).toHaveBeenCalledWith('PRTG', [`${s.id}#prtg.sensor_down`], NOW);
  });

  it('(1) filtro de picos: visto hace 2 min con umbral 3 no abre; a los 3 abre', async () => {
    const s = seen(sensor(1), 2);
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();

    seen(s, 3);
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    expect(odoo.createDeviationTicket).toHaveBeenCalledWith(CLIENT, 7, [3], expect.stringContaining('Atalaya'), expect.stringContaining('SRV01'));
    expect(tickets.saveCovering).toHaveBeenCalledWith(s.id, CLIENT, 500, expect.objectContaining({ level: 'sensor', signalKey: 'prtg.sensor_down' }));
    expect(firstSeen.markTicketed).toHaveBeenCalledWith(key(s), NOW);
    expect(ticketLog.record).toHaveBeenCalledWith(expect.objectContaining({
      odooTicketId: 500, source: 'PRTG', trigger: 'AUTO', clientId: CLIENT, sourceRef: s.id,
    }));
  });

  it('ticket cerrado en Odoo con la alarma activa (autoTicketedAt, sin fila abierta) no reabre', async () => {
    const s = seen(sensor(1), 30, { autoTicketedAt: minAgo(20) });
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    expect(tickets.saveCovering).not.toHaveBeenCalled();
  });

  it('(2) señal con ticket automático apagado no abre', async () => {
    const s = seen(sensor(1), 10);
    await service.openTickets([s], rulesWith({ 'prtg.sensor_down': { autoTicket: false } }), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
  });

  it('(3) probe con ticket automático apagado: no abre un sensor, sí un ítem de probe', async () => {
    probeMap.set(PROBE_A, { clientId: CLIENT, autoTicket: false, autoTicketSince: null });
    const s = seen(sensor(1), 10);
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();

    const probe = seen(sensor(0, { level: 'probe', deviceObjid: null, deviceName: null, sensorObjid: null, sensorName: null }, {
      id: `PRTG:${CLIENT}:probe:${PROBE_A}`, signalKey: 'prtg.probe_disconnected', title: 'Probe A sin conexión',
    }), 10);
    await service.openTickets([probe], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    expect(tickets.saveCovering).toHaveBeenCalledWith(probe.id, CLIENT, 500, expect.objectContaining({ level: 'probe' }));
  });

  it('(4) reconocido o silenciado no abre', async () => {
    const ack = seen(sensor(1, { acknowledged: true }), 10);
    const muted = seen(sensor(2, { muted: true }), 10);
    await service.openTickets([ack, muted], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
  });

  it('(5) backlog: windowStartAt anterior al autoTicketSince del probe no abre', async () => {
    probeMap.set(PROBE_A, { clientId: CLIENT, autoTicket: true, autoTicketSince: minAgo(5) });
    const s = seen(sensor(1), 10, { windowStartAt: minAgo(11) });
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
  });

  it('no abre sin cliente, con fila abierta, ya ticketeado o sin equipo', async () => {
    const none = seen(sensor(1, {}, { clientId: null, id: 'PRTG:none:sensor:1' }), 10);
    const withRow = seen(sensor(2), 10);
    rows.push(openRow(withRow.id, 9));
    const ticketed = seen(sensor(3), 10, { autoTicketedAt: minAgo(5) });
    await service.openTickets([none, withRow, ticketed], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();

    settings.get.mockResolvedValue({ source: 'PRTG', helpdeskTeamId: null, tagIds: [] });
    integrationConfig.getOdoo.mockResolvedValue({ supportHelpdeskTeamId: null });
    const fresh = seen(sensor(4), 10);
    await service.openTickets([fresh], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
  });

  it('usa el equipo de soporte si la fuente PRTG no tiene equipo', async () => {
    settings.get.mockResolvedValue({ source: 'PRTG', helpdeskTeamId: null, tagIds: [] });
    const s = seen(sensor(1), 10);
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledWith(CLIENT, 1, [], expect.any(String), expect.any(String));
  });

  it('(6) device nuevo cuyo sensor absorbido tiene ticket 77: reusa 77 y postea 1 nota', async () => {
    const absorbedId = `PRTG:${CLIENT}:sensor:1`;
    rows.push(openRow(absorbedId, 77));
    const device = seen(sensor(0, {
      level: 'device', sensorObjid: null, sensorName: null, absorbedItemIds: [absorbedId, `PRTG:${CLIENT}:sensor:2`],
    }, { id: `PRTG:${CLIENT}:device:10`, signalKey: 'prtg.device_down', title: 'SRV01 caído' }), 10);
    await service.openTickets([device], rulesWith(), NOW);

    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    expect(tickets.saveCovering).toHaveBeenCalledWith(device.id, CLIENT, 77, expect.objectContaining({ level: 'device' }));
    expect(firstSeen.markTicketed).toHaveBeenCalledWith(key(device), NOW);
    expect(odoo.postSystemNote).toHaveBeenCalledTimes(1);
    expect(odoo.postSystemNote).toHaveBeenCalledWith(77, 'Device SRV01 caído');
  });

  it('sensor que vuelve con el device recuperado hace 5 min queda cubierto por el ticket del device', async () => {
    rows.push(openRow(`PRTG:${CLIENT}:device:10`, 88, {
      recoveredAt: minAgo(5), label: labelFor({ level: 'device', signalKey: 'prtg.device_down', deviceObjid: 10 }),
    }));
    const s = seen(sensor(1), 4);
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    expect(tickets.saveCovering).toHaveBeenCalledWith(s.id, CLIENT, 88, expect.anything());
    expect(odoo.postSystemNote).toHaveBeenCalledWith(88, 'Se suma: Sensor 1 en Down — Timeout');
  });

  it('sensor listado en absorbedItemIds de una fila padre abierta queda cubierto', async () => {
    const s = seen(sensor(1), 4);
    rows.push(openRow(`PRTG:${CLIENT}:probe:${PROBE_A}`, 66, {
      recoveredAt: minAgo(30), label: labelFor({ level: 'probe', signalKey: 'prtg.probe_disconnected', absorbedItemIds: [s.id] }),
    }));
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    expect(tickets.saveCovering).toHaveBeenCalledWith(s.id, CLIENT, 66, expect.anything());
  });

  it('(7) 6 elegibles de un cliente con umbral 5: 1 ticket agrupado + fila de grupo + 6 filas cubiertas', async () => {
    const items = [1, 2, 3, 4, 5, 6].map((n) => seen(sensor(n), 5));
    await service.openTickets(items, rulesWith(), NOW);

    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    const [, , , title, description] = odoo.createDeviationTicket.mock.calls[0];
    expect(title).toBe('Múltiples alertas en Atalaya');
    expect(description).toContain('Sensor 1 en Down — Timeout');
    expect(description).toContain('Sensor 6 en Down — Timeout');
    const groupId = `PRTG:${CLIENT}:group:${NOW.getTime()}`;
    expect(tickets.saveCovering).toHaveBeenCalledWith(groupId, CLIENT, 500, expect.objectContaining({
      level: 'group', signalKey: 'prtg.multiple_alerts', absorbedItemIds: items.map((i) => i.id),
    }));
    for (const i of items) {
      expect(tickets.saveCovering).toHaveBeenCalledWith(i.id, CLIENT, 500, expect.anything());
      expect(firstSeen.markTicketed).toHaveBeenCalledWith(key(i), NOW);
    }
    expect(tickets.saveCovering).toHaveBeenCalledTimes(7);
    expect(ticketLog.record).toHaveBeenCalledTimes(1);
    expect(ticketLog.record).toHaveBeenCalledWith(expect.objectContaining({ odooTicketId: 500, sourceRef: groupId, trigger: 'AUTO' }));
  });

  it('con 5 elegibles (no supera el umbral) abre uno por ítem', async () => {
    const items = [1, 2, 3, 4, 5].map((n) => seen(sensor(n), 5));
    await service.openTickets(items, rulesWith(), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(5);
  });

  // Ventana de 3 min contada desde que cada alerta pasa su filtro de picos (3 min por defecto):
  // visto hace 3..6 min = dentro; hace más de 6 = fuera.
  it('agrupa una ráfaga recién pasado el filtro de picos (visto hace 3 min, umbral de picos 3)', async () => {
    const items = [1, 2, 3, 4, 5, 6].map((n) => seen(sensor(n), 3));
    await service.openTickets(items, rulesWith(), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    expect(odoo.createDeviationTicket.mock.calls[0][3]).toBe('Múltiples alertas en Atalaya');
  });

  it('cuenta los ya ticketeados automáticamente dentro de la ventana de 3 min', async () => {
    const old = [1, 2, 3, 4].map((n) => seen(sensor(n), 5, { autoTicketedAt: minAgo(2) }));
    const fresh = [5, 6].map((n) => seen(sensor(n), 3));
    await service.openTickets([...old, ...fresh], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    expect(odoo.createDeviationTicket.mock.calls[0][3]).toBe('Múltiples alertas en Atalaya');
  });

  it('no cuenta los ticketeados fuera de la ventana (vistos hace más de 3 + 3 min)', async () => {
    const old = [1, 2, 3, 4].map((n) => seen(sensor(n), 7, { autoTicketedAt: minAgo(4) }));
    const fresh = [5, 6].map((n) => seen(sensor(n), 3));
    await service.openTickets([...old, ...fresh], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(2);
  });

  it('agrupación apagada (multiple_alerts deshabilitada) abre uno por ítem', async () => {
    const items = [1, 2, 3, 4, 5, 6].map((n) => seen(sensor(n), 5));
    await service.openTickets(items, rulesWith({ 'prtg.multiple_alerts': { enabled: false } }), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(6);
  });

  it('agrupa aunque multiple_alerts tenga el ticket automático apagado (solo cuenta que esté habilitada)', async () => {
    const items = [1, 2, 3, 4, 5, 6].map((n) => seen(sensor(n), 5));
    await service.openTickets(items, rulesWith({ 'prtg.multiple_alerts': { autoTicket: false } }), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    expect(odoo.createDeviationTicket.mock.calls[0][3]).toBe('Múltiples alertas en Atalaya');
  });

  it('(8) grupo creado hace 2 min: el ítem nuevo se suma con nota; grupo de hace 4 min: ticket propio', async () => {
    const groupId = `PRTG:${CLIENT}:group:${minAgo(2).getTime()}`;
    rows.push(openRow(groupId, 90, { createdAt: minAgo(2), label: labelFor({ level: 'group', signalKey: 'prtg.multiple_alerts' }) }));
    const s = seen(sensor(7), 3);
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    expect(tickets.saveCovering).toHaveBeenCalledWith(s.id, CLIENT, 90, expect.anything());
    expect(firstSeen.markTicketed).toHaveBeenCalledWith(key(s), NOW);
    expect(odoo.postSystemNote).toHaveBeenCalledWith(90, 'Se suma: Sensor 7 en Down — Timeout');

    rows[0] = { ...rows[0], createdAt: minAgo(4) };
    tickets.saveCovering.mockClear();
    await service.openTickets([s], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    expect(tickets.saveCovering).toHaveBeenCalledWith(s.id, CLIENT, 500, expect.anything());
  });

  it('(9) ONDRA con 3 ítems en probe A y 3 en probe B, umbral 5: 1 ticket agrupado', async () => {
    const a = [1, 2, 3].map((n) => seen(sensor(n), 5));
    const b = [4, 5, 6].map((n) => seen(sensor(n, { probeObjid: PROBE_B, probeName: 'Probe B' }), 5));
    await service.openTickets([...a, ...b], rulesWith(), NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    expect(tickets.saveCovering).toHaveBeenCalledTimes(7);
  });

  it('(10) Odoo rechaza el 2º de 3: 1º y 3º abiertos, 2º sin markTicketed', async () => {
    const items = [1, 2, 3].map((n) => seen(sensor(n), 5));
    odoo.createDeviationTicket
      .mockResolvedValueOnce(501)
      .mockRejectedValueOnce(new Error('Odoo caído'))
      .mockResolvedValueOnce(503);
    await expect(service.openTickets(items, rulesWith(), NOW)).resolves.toBeUndefined();

    expect(tickets.saveCovering).toHaveBeenCalledWith(items[0].id, CLIENT, 501, expect.anything());
    expect(tickets.saveCovering).toHaveBeenCalledWith(items[2].id, CLIENT, 503, expect.anything());
    expect(firstSeen.markTicketed).toHaveBeenCalledWith(key(items[0]), NOW);
    expect(firstSeen.markTicketed).toHaveBeenCalledWith(key(items[2]), NOW);
    expect(firstSeen.markTicketed).not.toHaveBeenCalledWith(key(items[1]), expect.anything());
  });

  it('Odoo abre el ticket pero falla guardar la fila: igual marca ticketeado para no reabrir', async () => {
    const s = seen(sensor(1), 5);
    tickets.saveCovering.mockRejectedValueOnce(new Error('DB caída'));
    await expect(service.openTickets([s], rulesWith(), NOW)).resolves.toBeUndefined();
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    expect(firstSeen.markTicketed).toHaveBeenCalledWith(key(s), NOW);
  });

  it('(11) Warning visto hace 1 h sin ticket pasa a Down: la clave de Down es nueva y abre al cumplir el umbral', async () => {
    const rules = rulesWith({
      'prtg.sensor_warning': { autoTicket: false },
      'prtg.sensor_down': { autoTicketSince: minAgo(30) },
    });
    const warning = sensor(1, {}, { signalKey: 'prtg.sensor_warning', severity: 'WARN', title: 'Sensor 1 en Warning' });
    // El Warning entró antes de activar la señal Down (backlog de la regla), pero esa entrada es de otra clave.
    fsMap.set(key(warning), fsRow(key(warning), 60, { windowStartAt: null }));
    const down = sensor(1);
    fsMap.set(key(down), fsRow(key(down), 3, { windowStartAt: minAgo(4) }));

    await service.openTickets([down], rules, NOW);
    expect(firstSeen.sync).toHaveBeenCalledWith('PRTG', [`${down.id}#prtg.sensor_down`], NOW);
    expect(odoo.createDeviationTicket).toHaveBeenCalledTimes(1);
    expect(tickets.saveCovering).toHaveBeenCalledWith(down.id, CLIENT, 500, expect.objectContaining({ signalKey: 'prtg.sensor_down' }));
  });

  describe('openManual', () => {
    it('abre el ticket sin elegibilidad, registra MANUAL y marca ticketeado', async () => {
      probeMap.set(PROBE_A, { clientId: CLIENT, autoTicket: false, autoTicketSince: null });
      const s = sensor(1);
      const result = await service.openManual(s, rulesWith({ 'prtg.sensor_down': { autoTicket: false } }), 'user-1', NOW);
      expect(result).toEqual({ odooTicketId: 500 });
      expect(tickets.saveCovering).toHaveBeenCalledWith(s.id, CLIENT, 500, expect.objectContaining({ level: 'sensor' }));
      expect(firstSeen.markTicketed).toHaveBeenCalledWith(key(s), NOW);
      expect(ticketLog.record).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'MANUAL', userId: 'user-1', source: 'PRTG' }));
    });

    it('rechaza sin cliente, ítem no activo o con ticket abierto', async () => {
      await expect(service.openManual(sensor(1, {}, { clientId: null }), rulesWith(), 'u', NOW)).rejects.toThrow('cliente');
      await expect(service.openManual(sensor(1, {}, { severity: 'OK' }), rulesWith(), 'u', NOW)).rejects.toThrow('activos');
      rows.push(openRow(sensor(1).id, 9));
      await expect(service.openManual(sensor(1), rulesWith(), 'u', NOW)).rejects.toThrow('ya tiene');
      expect(odoo.createDeviationTicket).not.toHaveBeenCalled();
    });
  });
});
