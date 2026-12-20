import { BadRequestException } from '@nestjs/common';
import { PrtgPollCron } from './prtg-poll.cron';
import { PrtgSnapshotStore } from './prtg-snapshot.store';
import { EffectiveMonitoringRules } from '../monitoring-signal-rules.service';
import type { PrtgAlarmSensor } from '../../integrations/prtg/prtg.types';

function alarm(objid: number, probeObjid: number): PrtgAlarmSensor {
  return {
    objid, name: `Sensor ${objid}`, deviceObjid: 10 + objid, deviceName: `DEV${objid}`, group: 'G', probeObjid,
    probeName: `Probe ${probeObjid}`, statusRaw: 5, message: 'Timeout', lastValue: '', downSince: null, tags: [],
  };
}

describe('PrtgPollCron', () => {
  let api: { getAlarmSensors: jest.Mock; getProbes: jest.Mock; sensorUrl: jest.Mock };
  let probes: { clientByProbe: jest.Mock };
  let mutes: { mutedIds: jest.Mock };
  let clientRepo: { find: jest.Mock };
  let signalRules: { getEffective: jest.Mock };
  let ticketing: { openTickets: jest.Mock };
  let lifecycle: { process: jest.Mock; releaseClosed: jest.Mock };
  let notifications: { create: jest.Mock };
  let firstSeen: { sync: jest.Mock };
  let store: PrtgSnapshotStore;
  let cron: PrtgPollCron;

  beforeEach(() => {
    api = {
      getAlarmSensors: jest.fn().mockResolvedValue([alarm(1, 100), alarm(2, 200), alarm(3, 300)]),
      getProbes: jest.fn().mockResolvedValue([
        { objid: 100, name: 'Probe 100', connected: true },
        { objid: 200, name: 'Probe 200', connected: true },
        { objid: 300, name: 'Probe 300', connected: true },
      ]),
      sensorUrl: jest.fn(async (objid: number) => `https://prtg.local/sensor.htm?id=${objid}`),
    };
    probes = {
      clientByProbe: jest.fn().mockResolvedValue(new Map([
        [100, { clientId: 'active', autoTicket: true, autoTicketSince: null }],
        [200, { clientId: 'inactive', autoTicket: true, autoTicketSince: null }],
      ])),
    };
    mutes = { mutedIds: jest.fn().mockResolvedValue(new Set<number>()) };
    clientRepo = {
      find: jest.fn().mockResolvedValue([
        { id: 'active', name: 'Atalaya', isActive: true },
        { id: 'inactive', name: 'Viejo', isActive: false },
      ]),
    };
    signalRules = { getEffective: jest.fn().mockResolvedValue(new EffectiveMonitoringRules([], [])) };
    ticketing = { openTickets: jest.fn().mockResolvedValue(undefined) };
    lifecycle = { process: jest.fn().mockResolvedValue(undefined), releaseClosed: jest.fn().mockResolvedValue(undefined) };
    notifications = { create: jest.fn().mockResolvedValue({}) };
    firstSeen = { sync: jest.fn() };
    store = new PrtgSnapshotStore();
    cron = new PrtgPollCron(
      api as never, probes as never, mutes as never, clientRepo as never, signalRules as never, store,
      ticketing as never, lifecycle as never, notifications as never,
    );
  });

  it('lectura OK: guarda la foto (sin clientes inactivos, con Sin cliente), abre tickets y procesa el ciclo de vida', async () => {
    await cron.poll();

    const snap = store.get();
    expect(snap.ok).toBe(true);
    expect(snap.items.map((i) => i.id).sort()).toEqual(['PRTG:active:sensor:1', 'PRTG:none:sensor:3']);
    expect(snap.items.find((i) => i.id === 'PRTG:active:sensor:1')).toMatchObject({
      clientName: 'Atalaya', detail: { prtgUrl: 'https://prtg.local/sensor.htm?id=1' },
    });
    expect(ticketing.openTickets).toHaveBeenCalledWith(snap.items, expect.any(EffectiveMonitoringRules), expect.any(Date));
    // El ciclo de vida ve todo lo que está en alarma (incluido el cliente inactivo): no hay recuperación falsa.
    const processed = lifecycle.process.mock.calls[0][0].map((i: { id: string }) => i.id).sort();
    expect(processed).toEqual(['PRTG:active:sensor:1', 'PRTG:inactive:sensor:2', 'PRTG:none:sensor:3']);
    // Y las alarmas crudas: la recuperación se decide contra PRTG, no contra los ítems armados.
    expect(lifecycle.process.mock.calls[0][1]).toEqual({
      sensorObjids: new Set([1, 2, 3]), deviceObjids: new Set([11, 12, 13]), disconnectedProbeObjids: new Set(),
    });
  });

  it('pasa las probes desconectadas y descarta sensores fuera de 4/5/13/14', async () => {
    api.getAlarmSensors.mockResolvedValue([alarm(1, 100), { ...alarm(2, 100), statusRaw: 1 }]);
    api.getProbes.mockResolvedValue([{ objid: 100, name: 'Probe 100', connected: false }]);
    await cron.poll();
    expect(lifecycle.process.mock.calls[0][1]).toEqual({
      sensorObjids: new Set([1]), deviceObjids: new Set([11]), disconnectedProbeObjids: new Set([100]),
    });
  });

  it('(1) lectura fallida: no abre tickets, no procesa ciclo de vida ni sincroniza first-seen; la foto queda ok:false', async () => {
    api.getAlarmSensors.mockRejectedValue(new Error('No se pudo conectar con PRTG: timeout'));

    await cron.poll();

    expect(ticketing.openTickets).not.toHaveBeenCalled();
    expect(lifecycle.process).not.toHaveBeenCalled();
    expect(firstSeen.sync).not.toHaveBeenCalled();
    expect(store.get()).toMatchObject({ ok: false, error: 'No se pudo conectar con PRTG: timeout' });
  });

  it('(2) la 3ª falla seguida crea una notificación, la 4ª no; una lectura OK y otra racha de 3 crea otra', async () => {
    api.getAlarmSensors.mockRejectedValue(new Error('caído'));
    await cron.poll();
    await cron.poll();
    expect(notifications.create).not.toHaveBeenCalled();
    await cron.poll();
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.create).toHaveBeenCalledWith('PRTG_UNREACHABLE', { since: store.get().failingSince });
    await cron.poll();
    expect(notifications.create).toHaveBeenCalledTimes(1);

    api.getAlarmSensors.mockResolvedValueOnce([]);
    await cron.poll();
    expect(store.get().ok).toBe(true);

    await cron.poll();
    await cron.poll();
    await cron.poll();
    expect(notifications.create).toHaveBeenCalledTimes(2);
  });

  it('PRTG sin configurar: no cuenta como caída ni avisa', async () => {
    api.getAlarmSensors.mockRejectedValue(new BadRequestException('PRTG no está configurado'));
    for (let i = 0; i < 4; i++) await cron.poll();
    expect(notifications.create).not.toHaveBeenCalled();
    expect(store.get()).toMatchObject({ ok: false, error: 'PRTG no está configurado' });
  });

  it('(3) con una corrida en vuelo, la siguiente sale sin pegarle a la API', async () => {
    let release!: () => void;
    api.getAlarmSensors.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve([]); }));

    const first = cron.poll();
    await cron.poll();
    expect(api.getAlarmSensors).toHaveBeenCalledTimes(1);

    release();
    await first;
    await cron.poll();
    expect(api.getAlarmSensors).toHaveBeenCalledTimes(2);
  });

  it('releaseClosed delega en el ciclo de vida y no se solapa consigo mismo', async () => {
    let release!: () => void;
    lifecycle.releaseClosed.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));

    const first = cron.releaseClosed();
    await cron.releaseClosed();
    expect(lifecycle.releaseClosed).toHaveBeenCalledTimes(1);
    release();
    await first;
  });
});
