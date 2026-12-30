import { PrtgSnapshotStore } from './prtg-snapshot.store';
import type { MonitoringItemDto, PrtgItemDetail } from '../dto/monitoring-item.dto';

const T1 = new Date('2026-12-20T12:00:00Z');
const T2 = new Date('2026-12-20T12:01:00Z');

function sensorItem(objid: number): MonitoringItemDto {
  return {
    id: `PRTG:c1:sensor:${objid}`, source: 'PRTG', signalKey: 'prtg.sensor_down', provider: 'PRTG', severity: 'CRIT',
    clientId: 'c1', clientName: 'C', title: 't', subtitle: '', count: 1, since: null, odooTicketId: null,
    detail: { kind: 'PRTG', level: 'sensor', sensorObjid: objid, muted: false } as PrtgItemDetail,
  };
}

describe('PrtgSnapshotStore', () => {
  it('arranca sin lectura (ok false)', () => {
    const store = new PrtgSnapshotStore();
    expect(store.get()).toMatchObject({ status: 'pending', ok: false, readAt: null, failingSince: null, items: [] });
  });

  it('set guarda la foto y resetea la racha de fallas', () => {
    const store = new PrtgSnapshotStore();
    store.fail('caído', T1);
    store.set([sensorItem(1)], T2);
    expect(store.get()).toMatchObject({ status: 'ok', ok: true, error: null, readAt: T2.toISOString(), failingSince: null });
    expect(store.get().items).toHaveLength(1);
    expect(store.consecutiveFailures).toBe(0);
  });

  it('fail conserva la última foto, cuenta la racha y recuerda desde cuándo falla', () => {
    const store = new PrtgSnapshotStore();
    store.set([sensorItem(1)], T1);
    store.fail('caído', T1);
    store.fail('caído otra vez', T2);
    expect(store.get()).toMatchObject({
      status: 'down', ok: false, error: 'caído otra vez', failingSince: T1.toISOString(), readAt: T1.toISOString(),
    });
    expect(store.get().items).toHaveLength(1);
    expect(store.consecutiveFailures).toBe(2);
  });

  it('idle (PRTG sin configurar) vacía la foto sin contar falla', () => {
    const store = new PrtgSnapshotStore();
    store.fail('caído', T1);
    store.idle('PRTG no está configurado');
    expect(store.get()).toMatchObject({
      status: 'idle', ok: false, error: 'PRTG no está configurado', items: [], failingSince: null, readAt: null,
    });
    expect(store.consecutiveFailures).toBe(0);
  });

  it('markMuted marca el sensor como silenciado en la foto', () => {
    const store = new PrtgSnapshotStore();
    store.set([sensorItem(1), sensorItem(2)], T1);
    store.markMuted(2);
    const muted = store.get().items.map((i) => (i.detail as PrtgItemDetail).muted);
    expect(muted).toEqual([false, true]);
  });
});
