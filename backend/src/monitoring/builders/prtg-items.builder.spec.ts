import type { PrtgAlarmSensor, PrtgProbe } from '../../integrations/prtg/prtg.types';
import type { PrtgItemDetail } from '../dto/monitoring-item.dto';
import type { SignalResolver } from '../monitoring-signal-rules.service';
import { buildPrtgItems } from './prtg-items.builder';

const defaults: SignalResolver = () => ({ enabled: true, threshold: null });

function sensor(objid: number, over: Partial<PrtgAlarmSensor> = {}): PrtgAlarmSensor {
  return {
    objid, name: `S${objid}`, deviceObjid: 100, deviceName: 'Dev', group: 'G', probeObjid: 1, probeName: 'P1',
    statusRaw: 5, message: `msg ${objid}`, lastValue: '', downSince: null, tags: [], ...over,
  };
}

const probes: PrtgProbe[] = [{ objid: 1, name: 'P1', connected: true }, { objid: 2, name: 'P2', connected: true }];
const clients = new Map([[1, { clientId: 'c1', clientName: 'Cli' }], [2, { clientId: 'c1', clientName: 'Cli' }]]);

const build = (
  sensors: PrtgAlarmSensor[],
  over: { probes?: PrtgProbe[]; resolve?: SignalResolver; muted?: number[]; clients?: typeof clients } = {},
) =>
  buildPrtgItems({
    sensors,
    probes: over.probes ?? probes,
    clientByProbe: over.clients ?? clients,
    muted: new Set(over.muted ?? []),
    resolve: over.resolve ?? defaults,
    sensorUrl: (id) => `http://prtg/sensor.htm?id=${id}`,
  });

const det = (i: { detail: unknown }) => i.detail as PrtgItemDetail;

describe('buildPrtgItems', () => {
  it('disconnected probe absorbs its alarms into a single item', () => {
    const items = build(
      [
        sensor(10, { deviceObjid: 100, downSince: '2026-12-02T10:00:00.000Z' }),
        sensor(11, { deviceObjid: 100, statusRaw: 4, downSince: '2026-12-01T10:00:00.000Z' }),
        sensor(12, { deviceObjid: 101, deviceName: 'Dev2' }),
      ],
      { probes: [{ objid: 1, name: 'P1', connected: false }, probes[1]] },
    );
    expect(items).toHaveLength(1);
    const [i] = items;
    expect(i.id).toBe('PRTG:c1:probe:1');
    expect(i.signalKey).toBe('prtg.probe_disconnected');
    expect(i.severity).toBe('CRIT');
    expect(i.title).toBe('Probe P1 sin conexión');
    expect(i.count).toBe(4);
    expect(i.since).toBe('2026-12-01T10:00:00.000Z');
    expect(det(i).level).toBe('probe');
    expect(det(i).prtgUrl).toBeNull();
    expect(det(i).absorbed).toHaveLength(3);
    expect(det(i).absorbedItemIds).toEqual(['PRTG:c1:sensor:10', 'PRTG:c1:sensor:11', 'PRTG:c1:sensor:12']);
  });

  it('disconnected probe without alarms: item with null since', () => {
    const items = build([], { probes: [{ objid: 1, name: 'P1', connected: false }] });
    expect(items).toHaveLength(1);
    expect(items[0].since).toBeNull();
    expect(items[0].count).toBe(1);
  });

  it('ping down + other alarm in the same device -> one device item', () => {
    const items = build([
      sensor(20, { name: 'Ping', tags: ['pingsensor'], statusRaw: 5, downSince: '2026-12-03T00:00:00.000Z' }),
      sensor(21, { name: 'Disco', statusRaw: 4, downSince: '2026-12-02T00:00:00.000Z' }),
    ]);
    expect(items).toHaveLength(1);
    const [i] = items;
    expect(i.id).toBe('PRTG:c1:device:100');
    expect(i.signalKey).toBe('prtg.device_down');
    expect(i.title).toBe('Device Dev caído');
    expect(i.subtitle).toBe('msg 20');
    expect(i.count).toBe(2);
    expect(i.since).toBe('2026-12-02T00:00:00.000Z');
    expect(det(i).level).toBe('device');
    expect(det(i).prtgUrl).toBe('http://prtg/sensor.htm?id=20');
    expect(det(i).absorbedItemIds).toEqual(['PRTG:c1:sensor:21']);
    expect(det(i).absorbed[0]).toEqual({ sensorName: 'Disco', deviceName: 'Dev', severity: 'WARN', message: 'msg 21' });
  });

  it('acknowledged ping makes the device item acknowledged', () => {
    const [i] = build([sensor(20, { tags: ['pingsensor'], statusRaw: 13 })]);
    expect(i.signalKey).toBe('prtg.device_down');
    expect(det(i).acknowledged).toBe(true);
  });

  it('warning without ping down -> sensor WARN item', () => {
    const items = build([
      sensor(30, { name: 'Disco', statusRaw: 4, lastValue: '90 %' }),
      sensor(31, { name: 'Ping', tags: ['pingsensor'], statusRaw: 3 }),
    ]);
    expect(items).toHaveLength(1);
    const [i] = items;
    expect(i.id).toBe('PRTG:c1:sensor:30');
    expect(i.signalKey).toBe('prtg.sensor_warning');
    expect(i.severity).toBe('WARN');
    expect(i.title).toBe('Disco · Dev');
    expect(i.provider).toBe('PRTG');
    expect(i.source).toBe('PRTG');
    expect(i.odooTicketId).toBeNull();
    expect(i.count).toBe(1);
    expect(det(i)).toMatchObject({
      level: 'sensor', state: 'ACTIVE', recoveredAt: null, acknowledged: false, muted: false, lastValue: '90 %',
      sensorObjid: 30, deviceObjid: 100, probeObjid: 1, probeName: 'P1', group: 'G', prtgUrl: 'http://prtg/sensor.htm?id=30',
    });
  });

  it('status 13 -> CRIT acknowledged', () => {
    const [i] = build([sensor(40, { statusRaw: 13 })]);
    expect(i.signalKey).toBe('prtg.sensor_down');
    expect(i.severity).toBe('CRIT');
    expect(det(i).acknowledged).toBe(true);
  });

  it('status 14 -> sensor_down CRIT; ignored statuses produce nothing', () => {
    const items = build([sensor(41, { statusRaw: 14 }), sensor(42, { statusRaw: 1 }), sensor(43, { statusRaw: 7 })]);
    expect(items.map((i) => i.id)).toEqual(['PRTG:c1:sensor:41']);
  });

  it('unmapped probe -> none', () => {
    const [i] = build([sensor(50)], { clients: new Map() });
    expect(i.id).toBe('PRTG:none:sensor:50');
    expect(i.clientId).toBeNull();
    expect(i.clientName).toBe('Sin cliente');
  });

  it('disabled signal -> no item', () => {
    const off: SignalResolver = (key) => ({ enabled: key !== 'prtg.sensor_warning', threshold: null });
    expect(build([sensor(60, { statusRaw: 4 })], { resolve: off })).toHaveLength(0);
    expect(build([sensor(61, { statusRaw: 5 })], { resolve: off })).toHaveLength(1);
  });

  it('muted sensor and muted ping of device', () => {
    const [s] = build([sensor(70)], { muted: [70] });
    expect(det(s).muted).toBe(true);
    const [d] = build([sensor(71, { tags: ['pingsensor'] })], { muted: [71] });
    expect(det(d).muted).toBe(true);
    const [n] = build([sensor(72)]);
    expect(det(n).muted).toBe(false);
  });

  it('two probes of the same client share clientId', () => {
    const items = build([sensor(80, { probeObjid: 1 }), sensor(81, { probeObjid: 2, probeName: 'P2' })]);
    expect(items.map((i) => i.clientId)).toEqual(['c1', 'c1']);
  });
});
