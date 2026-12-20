import { MonitoringFirstSeenService } from './monitoring-first-seen.service';
import type { MonitoringItemFirstSeen } from './entities/monitoring-item-first-seen.entity';

/** Repo en memoria con la porción de la API de TypeORM que usa el servicio. */
function fakeRepo(rows: MonitoringItemFirstSeen[]) {
  return {
    rows,
    find: jest.fn(async () => [...rows]),
    findBy: jest.fn(async (where: { itemId: { value: string[] } }) => rows.filter((r) => where.itemId.value.includes(r.itemId))),
    save: jest.fn(async (r: MonitoringItemFirstSeen[]) => { rows.push(...r); return r; }),
    delete: jest.fn(async (ids: string[]) => {
      for (const id of ids) { const i = rows.findIndex((x) => x.itemId === id); if (i >= 0) rows.splice(i, 1); }
    }),
    update: jest.fn(async (id: string, patch: Partial<MonitoringItemFirstSeen>) => {
      const r = rows.find((x) => x.itemId === id); if (r) Object.assign(r, patch);
    }),
  };
}
const row = (itemId: string, firstSeenAt: Date, autoTicketedAt: Date | null = null) =>
  ({ itemId, firstSeenAt, autoTicketedAt, windowStartAt: null }) as MonitoringItemFirstSeen;

function fakeSettings(lastSyncedAt: Date | null = null) {
  const store: { row: { source: string; lastSyncedAt: Date | null } | null } = { row: null };
  if (lastSyncedAt) store.row = { source: 'BACKUP', lastSyncedAt };
  return {
    store,
    findOne: jest.fn(async () => store.row),
    upsert: jest.fn(async (r: { source: string; lastSyncedAt: Date | null }) => { store.row = { ...store.row, ...r }; }),
  };
}

describe('MonitoringFirstSeenService', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  const old = new Date('2026-12-01T10:00:00Z');

  it('inserta los faltantes con firstSeenAt = now y conserva los existentes', async () => {
    const repo = fakeRepo([row('BACKUP:a', old)]);
    const svc = new MonitoringFirstSeenService(repo as never, fakeSettings() as never);
    const map = await svc.sync('BACKUP', ['BACKUP:a', 'BACKUP:b'], now);
    expect(map.get('BACKUP:a')!.firstSeenAt).toEqual(old);
    expect(map.get('BACKUP:b')!.firstSeenAt).toEqual(now);
    expect(map.get('BACKUP:b')!.autoTicketedAt).toBeNull();
  });

  it('borra los ítems de la fuente que ya no están activos, sin tocar otras fuentes', async () => {
    const repo = fakeRepo([row('BACKUP:a', old), row('BACKUP:gone', old), row('NETWORK:x', old)]);
    const svc = new MonitoringFirstSeenService(repo as never, fakeSettings() as never);
    const map = await svc.sync('BACKUP', ['BACKUP:a'], now);
    expect([...map.keys()]).toEqual(['BACKUP:a']);
    expect(repo.rows.map((r) => r.itemId).sort()).toEqual(['BACKUP:a', 'NETWORK:x']);
  });

  it('un ítem que desaparece y reaparece tiene firstSeenAt nuevo y autoTicketedAt null', async () => {
    const repo = fakeRepo([row('BACKUP:a', old, old)]);
    const svc = new MonitoringFirstSeenService(repo as never, fakeSettings() as never);
    await svc.sync('BACKUP', [], now);
    const later = new Date('2026-12-10T10:00:00Z');
    const map = await svc.sync('BACKUP', ['BACKUP:a'], later);
    expect(map.get('BACKUP:a')!.firstSeenAt).toEqual(later);
    expect(map.get('BACKUP:a')!.autoTicketedAt).toBeNull();
  });

  it('conserva las filas con prefijo keep (cliente ilegible) y no pisa su windowStartAt al volver', async () => {
    const win = new Date('2026-12-02T10:00:00Z');
    const kept = { ...row('BACKUP:c1:backup.failed', old), windowStartAt: win } as MonitoringItemFirstSeen;
    const repo = fakeRepo([kept, row('BACKUP:c2:backup.failed', old)]);
    const svc = new MonitoringFirstSeenService(repo as never, fakeSettings(old) as never);
    // corrida 1: c1 ilegible (sin ítems activos suyos), c2 sigue activo
    await svc.sync('BACKUP', ['BACKUP:c2:backup.failed'], now, ['BACKUP:c1:']);
    expect(repo.rows.map((r) => r.itemId).sort()).toEqual(['BACKUP:c1:backup.failed', 'BACKUP:c2:backup.failed']);
    // corrida 2: c1 vuelve a ser legible: sigue con su ventana vieja
    const later = new Date('2026-12-10T10:00:00Z');
    const map = await svc.sync('BACKUP', ['BACKUP:c1:backup.failed', 'BACKUP:c2:backup.failed'], later);
    expect(map.get('BACKUP:c1:backup.failed')!.windowStartAt).toEqual(win);
    expect(map.get('BACKUP:c1:backup.failed')!.firstSeenAt).toEqual(old);
  });

  it('solo actualiza lastSyncedAt con upsert (nunca guarda la fila completa)', async () => {
    const settings = fakeSettings();
    const svc = new MonitoringFirstSeenService(fakeRepo([]) as never, settings as never);
    await svc.sync('BACKUP', [], now);
    expect(settings.upsert).toHaveBeenCalledWith({ source: 'BACKUP', lastSyncedAt: now }, ['source']);
  });

  it('markTicketed setea autoTicketedAt', async () => {
    const repo = fakeRepo([row('BACKUP:a', old)]);
    const svc = new MonitoringFirstSeenService(repo as never, fakeSettings() as never);
    await svc.markTicketed('BACKUP:a', now);
    expect(repo.update).toHaveBeenCalledWith('BACKUP:a', { autoTicketedAt: now });
  });

  it('primer sync: windowStartAt null y lastSyncedAt seteado; segundo sync: windowStartAt = primer sync', async () => {
    const repo = fakeRepo([]);
    const settings = fakeSettings();
    const svc = new MonitoringFirstSeenService(repo as never, settings as never);
    const first = await svc.sync('BACKUP', ['BACKUP:a'], now);
    expect(first.get('BACKUP:a')!.windowStartAt).toBeNull();
    expect(settings.store.row!.lastSyncedAt).toEqual(now);
    const later = new Date('2026-12-10T10:00:00Z');
    const second = await svc.sync('BACKUP', ['BACKUP:a', 'BACKUP:b'], later);
    expect(second.get('BACKUP:a')!.windowStartAt).toBeNull();
    expect(second.get('BACKUP:b')!.windowStartAt).toEqual(now);
    expect(settings.store.row!.lastSyncedAt).toEqual(later);
  });

  it('findByIds devuelve solo las filas pedidas (sin consultar si no hay ids)', async () => {
    const repo = fakeRepo([row('PRTG:a#k', old, now), row('PRTG:b#k', old)]);
    const svc = new MonitoringFirstSeenService(repo as never, fakeSettings() as never);
    expect((await svc.findByIds(['PRTG:a#k'])).map((r) => r.itemId)).toEqual(['PRTG:a#k']);
    expect(await svc.findByIds([])).toEqual([]);
    expect(repo.findBy).toHaveBeenCalledTimes(1);
  });
});
