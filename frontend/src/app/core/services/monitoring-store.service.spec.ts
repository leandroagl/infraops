import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { MonitoringStore } from './monitoring-store.service';
import { MonitoringService } from './monitoring.service';
import { BackupSnapshotResult, MonitoringItem, MonitoringSource, MonitoringSourceResult, PrtgItemDetail } from '../models/monitoring.models';

function makeItem(overrides: Partial<MonitoringItem> = {}): MonitoringItem {
  return {
    id: 'BACKUP:c1:backup.failed', source: 'BACKUP', signalKey: 'backup.failed', provider: 'Veeam', severity: 'CRIT',
    clientId: 'c1', clientName: 'Acme', title: 'Backup fallido', subtitle: 'FS', count: 1, since: null,
    odooTicketId: null,
    detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: '2026-12-09T10:00:00Z' },
    ...overrides,
  };
}

const result = (source: MonitoringSource, items: MonitoringItem[], ok = true): MonitoringSourceResult => ({
  source, ok, error: ok ? null : 'boom', readAt: '2026-12-09T10:00:00Z', items,
});

const SOURCE_OF: Record<string, MonitoringSource> = { backup: 'BACKUP', network: 'NETWORK', expiration: 'EXPIRATION', prtg: 'PRTG' };

describe('MonitoringStore', () => {
  let store: MonitoringStore;
  let service: jasmine.SpyObj<MonitoringService>;
  const saved = makeItem({ id: 'BACKUP:c1:backup.stale', severity: 'WARN' });
  const live = makeItem();
  const network = makeItem({ id: 'NETWORK:c2:wan', source: 'NETWORK', clientId: 'c2' });
  const prtgDetail: PrtgItemDetail = {
    kind: 'PRTG', level: 'sensor', probeObjid: 1, probeName: 'P', deviceObjid: 2, deviceName: 'SW', sensorObjid: 3,
    sensorName: 'Ping', group: null, message: 'down', lastValue: null, prtgUrl: null, acknowledged: false, muted: false,
    absorbed: [], absorbedItemIds: [], state: 'ACTIVE', recoveredAt: null,
  };
  const prtg = makeItem({ id: 'PRTG:c1:sensor:3', source: 'PRTG', provider: 'PRTG', detail: prtgDetail });

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-12-09T12:00:00Z'));
    service = jasmine.createSpyObj('MonitoringService', ['getSource', 'getBackupSnapshot', 'getBackupClient']);
    service.getSource.and.callFake((s: string) => of(result(SOURCE_OF[s], s === 'network' ? [network] : s === 'prtg' ? [prtg] : [])));
    service.getBackupSnapshot.and.returnValue(of<BackupSnapshotResult>({ ...result('BACKUP', [saved]), pendingClientIds: ['c1'] }));
    service.getBackupClient.and.returnValue(of(result('BACKUP', [live])));
    TestBed.configureTestingModule({ providers: [{ provide: MonitoringService, useValue: service }] });
    store = TestBed.inject(MonitoringStore);
  });

  afterEach(() => jasmine.clock().uninstall());

  const ids = (): string[] => store.state.items.map(i => i.id).sort();

  it('open() la primera vez lee las 4 fuentes (incluida PRTG)', () => {
    store.open();
    expect(service.getBackupSnapshot).toHaveBeenCalledTimes(1);
    expect(service.getSource.calls.allArgs()).toEqual([['network'], ['expiration'], ['prtg']]);
    expect(ids()).toEqual([live.id, network.id, prtg.id].sort());
  });

  it('el estado sobrevive: un open() posterior muestra lo último al instante', () => {
    store.open();
    const never = new Subject<MonitoringSourceResult>();
    service.getSource.and.returnValue(never);
    service.getBackupClient.and.returnValue(never);
    jasmine.clock().tick(31_000);
    store.open();
    expect(ids()).toEqual([live.id, network.id, prtg.id].sort());
  });

  it('no vuelve a leer una fuente leída hace menos de 30 s', () => {
    store.open();
    service.getSource.calls.reset();
    service.getBackupSnapshot.calls.reset();
    jasmine.clock().tick(10_000);
    store.open();
    expect(service.getSource).not.toHaveBeenCalled();
    expect(service.getBackupSnapshot).not.toHaveBeenCalled();
  });

  it('pasados 30 s, open() refresca en segundo plano', () => {
    store.open();
    service.getSource.calls.reset();
    jasmine.clock().tick(31_000);
    store.open();
    expect(service.getSource).toHaveBeenCalledTimes(3);
  });

  it('refresh() fuerza la lectura aunque sea reciente', () => {
    store.open();
    service.getSource.calls.reset();
    store.refresh();
    expect(service.getSource).toHaveBeenCalledTimes(3);
  });

  it('con datos de Backups en memoria no vuelve al snapshot: refresca solo en vivo', () => {
    store.open();
    const c1$ = new Subject<MonitoringSourceResult>();
    service.getBackupClient.and.returnValue(c1$);
    store.refreshSource('BACKUP');
    expect(ids()).toContain(live.id);
    expect(ids()).not.toContain(saved.id);
    c1$.next(result('BACKUP', [])); c1$.complete();
    expect(ids()).not.toContain(live.id);
  });

  it('una lectura en curso no se duplica en open()', () => {
    const pending = new Subject<MonitoringSourceResult>();
    service.getSource.and.returnValue(pending);
    store.open();
    service.getSource.calls.reset();
    jasmine.clock().tick(31_000);
    store.open();
    expect(service.getSource).not.toHaveBeenCalled();
  });

  describe('ticket recién abierto vs lecturas en curso', () => {
    it('una lectura de Backups que arrancó antes del ticket no lo borra', () => {
      const c1$ = new Subject<MonitoringSourceResult>();
      service.getBackupClient.and.returnValue(c1$);
      store.open();
      jasmine.clock().tick(1000);
      store.setTicket([live.id], 999);
      c1$.next(result('BACKUP', [live])); c1$.complete();
      expect(store.state.items.find(i => i.id === live.id)?.odooTicketId).toBe(999);
    });

    it('una lectura de Red que arrancó antes del ticket no lo borra', () => {
      const net$ = new Subject<MonitoringSourceResult>();
      service.getSource.and.callFake((s: string) => (s === 'network' ? net$ : of(result(SOURCE_OF[s], []))));
      store.open();
      jasmine.clock().tick(1000);
      store.setTicket([network.id], 555);
      net$.next(result('NETWORK', [network])); net$.complete();
      expect(store.state.items.find(i => i.id === network.id)?.odooTicketId).toBe(555);
    });

    it('una lectura que arrancó después del ticket manda (ya trae lo del backend)', () => {
      store.open();
      store.setTicket([network.id], 555);
      jasmine.clock().tick(1000);
      store.refreshSource('NETWORK');
      expect(store.state.items.find(i => i.id === network.id)?.odooTicketId).toBeNull();
    });
  });

  it('un cliente de Backups que no se pudo leer queda marcado hasta que se lea bien', () => {
    service.getBackupClient.and.returnValue(of(result('BACKUP', [], false)));
    store.refresh();
    expect(store.state.backupFailedClientIds).toEqual(['c1']);
    service.getBackupClient.and.returnValue(throwError(() => new Error('x')));
    store.refresh();
    expect(store.state.backupFailedClientIds).toEqual(['c1']);
    service.getBackupClient.and.returnValue(of(result('BACKUP', [live])));
    store.refresh();
    expect(store.state.backupFailedClientIds).toEqual([]);
  });

  it('un cliente que ya no tiene Backups por leer deja de figurar como fallido', () => {
    service.getBackupClient.and.returnValue(of(result('BACKUP', [], false)));
    store.refresh();
    service.getBackupSnapshot.and.returnValue(of<BackupSnapshotResult>({ ...result('BACKUP', []), pendingClientIds: [] }));
    store.refresh();
    expect(store.state.backupFailedClientIds).toEqual([]);
  });

  it('prtgPending es true solo mientras PRTG no tuvo su primera lectura', () => {
    service.getSource.and.callFake((s: string) => of({ ...result(SOURCE_OF[s], []), status: s === 'prtg' ? 'pending' as const : undefined }));
    store.refresh();
    expect(store.state.prtgPending).toBeTrue();
    service.getSource.and.callFake((s: string) => of(result(SOURCE_OF[s], [])));
    store.refresh();
    expect(store.state.prtgPending).toBeFalse();
  });

  it('setTicket con varios ítems (ticket agrupado de Red) actualiza todos', () => {
    store.open();
    store.setTicket([live.id, network.id], 777);
    expect(store.state.items.find(i => i.id === live.id)?.odooTicketId).toBe(777);
    expect(store.state.items.find(i => i.id === network.id)?.odooTicketId).toBe(777);
  });

  it('setTicket actualiza el ítem en memoria', () => {
    store.open();
    store.setTicket([live.id], 999);
    expect(store.state.items.find(i => i.id === live.id)?.odooTicketId).toBe(999);
  });

  it('error de una fuente queda en sourceErrors y no frena a las demás', () => {
    service.getSource.and.callFake((s: string) => (s === 'network'
      ? throwError(() => new Error('x')) as Observable<MonitoringSourceResult>
      : of(result('EXPIRATION', []))));
    store.open();
    expect(store.state.sourceErrors.NETWORK).toBeDefined();
    expect(store.state.loading.NETWORK).toBeFalse();
    expect(ids()).toContain(live.id);
  });

  describe('PRTG', () => {
    it('pollPrtg() relee solo PRTG y sin marcar loading (refresco silencioso)', () => {
      store.open();
      service.getSource.calls.reset();
      const pending = new Subject<MonitoringSourceResult>();
      service.getSource.and.returnValue(pending);
      store.pollPrtg();
      expect(service.getSource.calls.allArgs()).toEqual([['prtg']]);
      expect(store.state.loading.PRTG).toBeFalse();
    });

    it('pollPrtg() no se superpone con una lectura de PRTG en curso', () => {
      const pending = new Subject<MonitoringSourceResult>();
      service.getSource.and.callFake((s: string) => (s === 'prtg' ? pending : of(result(SOURCE_OF[s], []))));
      store.open();
      service.getSource.calls.reset();
      store.pollPrtg();
      expect(service.getSource).not.toHaveBeenCalled();
      pending.next(result('PRTG', [])); pending.complete();
      store.pollPrtg();
      expect(service.getSource).toHaveBeenCalledTimes(1);
    });

    it('ok:false deja prtgFailingSince (failingSince del backend) y conserva los ítems', () => {
      store.open();
      service.getSource.and.callFake((s: string) => of(s === 'prtg'
        ? { ...result('PRTG', [], false), failingSince: '2026-12-09T11:40:00Z' }
        : result(SOURCE_OF[s], [])));
      store.refreshSource('PRTG');
      expect(store.state.prtgFailingSince).toBe('2026-12-09T11:40:00Z');
      expect(store.state.sourceErrors.PRTG).toBeUndefined();
      expect(ids()).toContain(prtg.id);
    });

    it('status idle (PRTG sin configurar): sin banner ni "Sin lectura", sin ítems PRTG', () => {
      store.open();
      service.getSource.and.callFake((s: string) => of(s === 'prtg'
        ? { ...result('PRTG', [], false), readAt: null, status: 'idle' as const, failingSince: null }
        : result(SOURCE_OF[s], [])));
      store.refreshSource('PRTG');
      expect(store.state.prtgFailingSince).toBeNull();
      expect(store.state.sourceErrors.PRTG).toBeUndefined();
      expect(store.state.loading.PRTG).toBeFalse();
      expect(ids()).not.toContain(prtg.id);
    });

    it('status pending (sin lectura todavía desde el arranque): sin banner', () => {
      service.getSource.and.callFake((s: string) => of(s === 'prtg'
        ? { ...result('PRTG', [], false), readAt: null, status: 'pending' as const, failingSince: null }
        : result(SOURCE_OF[s], [])));
      store.open();
      expect(store.state.prtgFailingSince).toBeNull();
      expect(store.state.sourceErrors.PRTG).toBeUndefined();
      expect(store.state.loading.PRTG).toBeFalse();
    });

    it('status down: banner con failingSince del backend', () => {
      store.open();
      service.getSource.and.callFake((s: string) => of(s === 'prtg'
        ? { ...result('PRTG', [], false), status: 'down' as const, failingSince: '2026-12-09T11:40:00Z' }
        : result(SOURCE_OF[s], [])));
      store.refreshSource('PRTG');
      expect(store.state.prtgFailingSince).toBe('2026-12-09T11:40:00Z');
      expect(ids()).toContain(prtg.id);
    });

    it('setMuted(id, false) quita el silencio del ítem en memoria', () => {
      store.open();
      store.setMuted(prtg.id);
      expect((store.state.items.find(i => i.id === prtg.id)!.detail as PrtgItemDetail).muted).toBeTrue();
      store.setMuted(prtg.id, false);
      expect((store.state.items.find(i => i.id === prtg.id)!.detail as PrtgItemDetail).muted).toBeFalse();
    });

    it('una lectura OK limpia prtgFailingSince', () => {
      store.open();
      service.getSource.and.callFake((s: string) => of(s === 'prtg'
        ? { ...result('PRTG', [], false), failingSince: '2026-12-09T11:40:00Z' }
        : result(SOURCE_OF[s], [])));
      store.refreshSource('PRTG');
      service.getSource.and.callFake((s: string) => of(result(SOURCE_OF[s], [prtg])));
      store.refreshSource('PRTG');
      expect(store.state.prtgFailingSince).toBeNull();
    });

    it('error HTTP de PRTG: conserva ítems, muestra banner (hora del error) y no "Sin lectura"', () => {
      store.open();
      service.getSource.and.callFake((s: string) => (s === 'prtg'
        ? throwError(() => new Error('500')) as Observable<MonitoringSourceResult>
        : of(result(SOURCE_OF[s], []))));
      store.refreshSource('PRTG');
      expect(ids()).toContain(prtg.id);
      expect(store.state.sourceErrors.PRTG).toBeUndefined();
      expect(store.state.prtgFailingSince).toBe('2026-12-09T12:00:00.000Z');
      expect(store.state.loading.PRTG).toBeFalse();
      expect(store.state.prtgHasData).toBeTrue();
    });

    it('error HTTP repetido no corre la hora de inicio de la caída', () => {
      store.open();
      service.getSource.and.callFake((s: string) => (s === 'prtg'
        ? throwError(() => new Error('500')) as Observable<MonitoringSourceResult>
        : of(result(SOURCE_OF[s], []))));
      store.refreshSource('PRTG');
      jasmine.clock().tick(60_000);
      store.refreshSource('PRTG');
      expect(store.state.prtgFailingSince).toBe('2026-12-09T12:00:00.000Z');
    });

    it('sin ninguna lectura buena, prtgHasData es false', () => {
      service.getSource.and.callFake((s: string) => (s === 'prtg'
        ? throwError(() => new Error('500')) as Observable<MonitoringSourceResult>
        : of(result(SOURCE_OF[s], []))));
      store.open();
      expect(store.state.prtgFailingSince).not.toBeNull();
      expect(store.state.prtgHasData).toBeFalse();
    });

    it('setMuted marca el ítem silenciado en memoria sin releer', () => {
      store.open();
      service.getSource.calls.reset();
      store.setMuted(prtg.id);
      const d = store.state.items.find(i => i.id === prtg.id)?.detail as PrtgItemDetail;
      expect(d.muted).toBeTrue();
      expect(service.getSource).not.toHaveBeenCalled();
    });
  });
});
