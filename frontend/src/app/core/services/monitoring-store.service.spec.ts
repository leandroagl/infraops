import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { MonitoringStore } from './monitoring-store.service';
import { MonitoringService } from './monitoring.service';
import { BackupSnapshotResult, MonitoringItem, MonitoringSource, MonitoringSourceResult } from '../models/monitoring.models';

function makeItem(overrides: Partial<MonitoringItem> = {}): MonitoringItem {
  return {
    id: 'BACKUP:c1:backup.failed', source: 'BACKUP', signalKey: 'backup.failed', provider: 'Veeam', severity: 'CRIT',
    clientId: 'c1', clientName: 'Acme', title: 'Backup fallido', subtitle: 'FS', count: 1, since: null,
    odooTicketId: null,
    detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: '2026-12-09T10:00:00Z' },
    ...overrides,
  };
}

const result = (source: MonitoringSource, items: MonitoringItem[]): MonitoringSourceResult => ({
  source, ok: true, error: null, readAt: '2026-12-09T10:00:00Z', items,
});

describe('MonitoringStore', () => {
  let store: MonitoringStore;
  let service: jasmine.SpyObj<MonitoringService>;
  const saved = makeItem({ id: 'BACKUP:c1:backup.stale', severity: 'WARN' });
  const live = makeItem();
  const network = makeItem({ id: 'NETWORK:c2:wan', source: 'NETWORK', clientId: 'c2' });

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-12-09T12:00:00Z'));
    service = jasmine.createSpyObj('MonitoringService', ['getSource', 'getBackupSnapshot', 'getBackupClient']);
    service.getSource.and.callFake((s: string) => of(result(s === 'network' ? 'NETWORK' : 'EXPIRATION', s === 'network' ? [network] : [])));
    service.getBackupSnapshot.and.returnValue(of<BackupSnapshotResult>({ ...result('BACKUP', [saved]), pendingClientIds: ['c1'] }));
    service.getBackupClient.and.returnValue(of(result('BACKUP', [live])));
    TestBed.configureTestingModule({ providers: [{ provide: MonitoringService, useValue: service }] });
    store = TestBed.inject(MonitoringStore);
  });

  afterEach(() => jasmine.clock().uninstall());

  const ids = (): string[] => store.state.items.map(i => i.id).sort();

  it('open() la primera vez lee las 3 fuentes', () => {
    store.open();
    expect(service.getBackupSnapshot).toHaveBeenCalledTimes(1);
    expect(service.getSource.calls.allArgs()).toEqual([['network'], ['expiration']]);
    expect(ids()).toEqual([live.id, network.id].sort());
  });

  it('el estado sobrevive: un open() posterior muestra lo último al instante', () => {
    store.open();
    const never = new Subject<MonitoringSourceResult>();
    service.getSource.and.returnValue(never);
    service.getBackupClient.and.returnValue(never);
    jasmine.clock().tick(31_000);
    store.open();
    expect(ids()).toEqual([live.id, network.id].sort());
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
    expect(service.getSource).toHaveBeenCalledTimes(2);
  });

  it('refresh() fuerza la lectura aunque sea reciente', () => {
    store.open();
    service.getSource.calls.reset();
    store.refresh();
    expect(service.getSource).toHaveBeenCalledTimes(2);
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
      store.setTicket(live.id, 999);
      c1$.next(result('BACKUP', [live])); c1$.complete();
      expect(store.state.items.find(i => i.id === live.id)?.odooTicketId).toBe(999);
    });

    it('una lectura de Red que arrancó antes del ticket no lo borra', () => {
      const net$ = new Subject<MonitoringSourceResult>();
      service.getSource.and.callFake((s: string) => (s === 'network' ? net$ : of(result('EXPIRATION', []))));
      store.open();
      jasmine.clock().tick(1000);
      store.setTicket(network.id, 555);
      net$.next(result('NETWORK', [network])); net$.complete();
      expect(store.state.items.find(i => i.id === network.id)?.odooTicketId).toBe(555);
    });

    it('una lectura que arrancó después del ticket manda (ya trae lo del backend)', () => {
      store.open();
      store.setTicket(network.id, 555);
      jasmine.clock().tick(1000);
      store.refreshSource('NETWORK');
      expect(store.state.items.find(i => i.id === network.id)?.odooTicketId).toBeNull();
    });
  });

  it('setTicket actualiza el ítem en memoria', () => {
    store.open();
    store.setTicket(live.id, 999);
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
});
