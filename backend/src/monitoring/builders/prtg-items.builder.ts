import type { PrtgAlarmSensor, PrtgProbe } from '../../integrations/prtg/prtg.types';
import type { MonitoringItemDto, PrtgAbsorbedAlarm, PrtgItemDetail } from '../dto/monitoring-item.dto';
import type { SignalResolver } from '../monitoring-signal-rules.service';

export interface PrtgBuildInput {
  sensors: PrtgAlarmSensor[];
  probes: PrtgProbe[];
  clientByProbe: Map<number, { clientId: string; clientName: string }>;
  muted: Set<number>;
  resolve: SignalResolver;
  sensorUrl: (objid: number) => string;
}

const PING_TAG = 'pingsensor';
const ACK = 13;
const DOWN_STATUSES = [5, 14, ACK];
const ALARM_STATUSES = [4, ...DOWN_STATUSES];

const isPing = (s: PrtgAlarmSensor) => s.tags.includes(PING_TAG);

function oldest(dates: (string | null)[]): string | null {
  const valid = dates.filter((d): d is string => !!d);
  if (!valid.length) return null;
  return valid.reduce((a, b) => (new Date(b).getTime() < new Date(a).getTime() ? b : a));
}

export function buildPrtgItems(input: PrtgBuildInput): MonitoringItemDto[] {
  const { probes, clientByProbe, muted, resolve, sensorUrl } = input;
  const alarms = input.sensors.filter((s) => ALARM_STATUSES.includes(s.statusRaw));
  const items: MonitoringItemDto[] = [];
  const consumed = new Set<number>();

  const clientOf = (probeObjid: number) => {
    const c = clientByProbe.get(probeObjid);
    return { clientId: c?.clientId ?? null, clientName: c?.clientName ?? 'Sin cliente' };
  };
  const idPrefix = (clientId: string | null) => `PRTG:${clientId ?? 'none'}`;
  const absorb = (list: PrtgAlarmSensor[], clientId: string | null) => ({
    absorbed: list.map<PrtgAbsorbedAlarm>((s) => ({
      sensorName: s.name,
      deviceName: s.deviceName,
      severity: s.statusRaw === 4 ? 'WARN' : 'CRIT',
      message: s.message,
    })),
    absorbedItemIds: list.map((s) => `${idPrefix(clientId)}:sensor:${s.objid}`),
  });

  // 1. Disconnected probes absorb all their alarms.
  for (const probe of probes) {
    if (probe.connected) continue;
    const { clientId, clientName } = clientOf(probe.objid);
    if (!resolve('prtg.probe_disconnected', clientId).enabled) continue;
    const own = alarms.filter((s) => s.probeObjid === probe.objid);
    own.forEach((s) => consumed.add(s.objid));
    const detail: PrtgItemDetail = {
      kind: 'PRTG', level: 'probe', probeObjid: probe.objid, probeName: probe.name,
      deviceObjid: null, deviceName: null, sensorObjid: null, sensorName: null, group: null,
      message: '', lastValue: null, prtgUrl: null, acknowledged: false, muted: false,
      ...absorb(own, clientId), state: 'ACTIVE', recoveredAt: null,
    };
    items.push({
      id: `${idPrefix(clientId)}:probe:${probe.objid}`,
      source: 'PRTG', signalKey: 'prtg.probe_disconnected', provider: 'PRTG', severity: 'CRIT',
      clientId, clientName, title: `Probe ${probe.name} sin conexión`, subtitle: '',
      count: 1 + own.length, since: oldest(own.map((s) => s.downSince)), odooTicketId: null, detail,
    });
  }

  // 2. Devices whose ping sensor is down absorb the rest of their alarms.
  const pingDown = alarms.filter((s) => !consumed.has(s.objid) && isPing(s) && DOWN_STATUSES.includes(s.statusRaw));
  for (const ping of pingDown) {
    if (consumed.has(ping.objid)) continue;
    const { clientId, clientName } = clientOf(ping.probeObjid);
    if (!resolve('prtg.device_down', clientId).enabled) continue;
    const others = alarms.filter((s) => !consumed.has(s.objid) && s.deviceObjid === ping.deviceObjid && s.objid !== ping.objid);
    consumed.add(ping.objid);
    others.forEach((s) => consumed.add(s.objid));
    const detail: PrtgItemDetail = {
      kind: 'PRTG', level: 'device', probeObjid: ping.probeObjid, probeName: ping.probeName,
      deviceObjid: ping.deviceObjid, deviceName: ping.deviceName, sensorObjid: null, sensorName: null,
      group: ping.group, message: ping.message, lastValue: ping.lastValue || null, prtgUrl: sensorUrl(ping.objid),
      acknowledged: ping.statusRaw === ACK, muted: muted.has(ping.objid),
      ...absorb(others, clientId), state: 'ACTIVE', recoveredAt: null,
    };
    items.push({
      id: `${idPrefix(clientId)}:device:${ping.deviceObjid}`,
      source: 'PRTG', signalKey: 'prtg.device_down', provider: 'PRTG', severity: 'CRIT',
      clientId, clientName, title: `Device ${ping.deviceName} caído`, subtitle: ping.message,
      count: 1 + others.length, since: oldest([ping.downSince, ...others.map((s) => s.downSince)]),
      odooTicketId: null, detail,
    });
  }

  // 3. Everything else: one item per sensor.
  for (const s of alarms) {
    if (consumed.has(s.objid)) continue;
    const { clientId, clientName } = clientOf(s.probeObjid);
    const signalKey = s.statusRaw === 4 ? 'prtg.sensor_warning' : 'prtg.sensor_down';
    if (!resolve(signalKey, clientId).enabled) continue;
    const detail: PrtgItemDetail = {
      kind: 'PRTG', level: 'sensor', probeObjid: s.probeObjid, probeName: s.probeName,
      deviceObjid: s.deviceObjid, deviceName: s.deviceName, sensorObjid: s.objid, sensorName: s.name,
      group: s.group, message: s.message, lastValue: s.lastValue || null, prtgUrl: sensorUrl(s.objid),
      acknowledged: s.statusRaw === ACK, muted: muted.has(s.objid),
      absorbed: [], absorbedItemIds: [], state: 'ACTIVE', recoveredAt: null,
    };
    items.push({
      id: `${idPrefix(clientId)}:sensor:${s.objid}`,
      source: 'PRTG', signalKey, provider: 'PRTG', severity: s.statusRaw === 4 ? 'WARN' : 'CRIT',
      clientId, clientName, title: `${s.name} · ${s.deviceName}`, subtitle: s.message,
      count: 1, since: s.downSince, odooTicketId: null, detail,
    });
  }

  return items;
}
