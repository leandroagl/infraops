import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { MonitoringComponent } from './monitoring.component';
import { MonitoringDrawerComponent } from './components/monitoring-drawer/monitoring-drawer.component';
import { MonitoringItemRowComponent } from './components/monitoring-item-row/monitoring-item-row.component';
import { OdooUrlService } from '../../core/services/odoo-url.service';
import { AuthService } from '../../core/services/auth.service';
import { MonitoringService } from '../../core/services/monitoring.service';
import { MonitoringStore } from '../../core/services/monitoring-store.service';
import { MonitoringItem, MonitoringSource, MonitoringSourceResult, PrtgItemDetail } from '../../core/models/monitoring.models';

function makeItem(overrides: Partial<MonitoringItem> = {}): MonitoringItem {
  return {
    id: 'BACKUP:c1:failed', source: 'BACKUP', signalKey: 'failed', provider: 'Veeam', severity: 'CRIT',
    clientId: 'c1', clientName: 'Acme', title: 'Backup fallido', subtitle: 'FS', count: 1, since: null,
    odooTicketId: null,
    detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: '2026-12-08T07:00:00Z' },
    ...overrides,
  };
}

const expirationDetail = (daysUntil: number): MonitoringItem['detail'] => ({
  kind: 'EXPIRATION', type: 'domain', itemName: 'x.com', expireDate: '2026-12-20', daysUntil, thresholdDays: 15,
});

const result = (source: MonitoringSource, items: MonitoringItem[], ok = true): MonitoringSourceResult => ({
  source, ok, error: ok ? null : 'boom', readAt: '2026-12-08T07:00:00Z', items,
});

describe('MonitoringComponent', () => {
  let fixture: ComponentFixture<MonitoringComponent>;
  let component: MonitoringComponent;
  let service: jasmine.SpyObj<MonitoringService>;
  let role = 'ADMIN';
  let responses: Record<string, Observable<MonitoringSourceResult>>;
  let router: jasmine.SpyObj<Router>;
  let queryParams: BehaviorSubject<ParamMap>;

  const backup = makeItem();
  const network = makeItem({
    id: 'NETWORK:c2:wan', source: 'NETWORK', provider: 'UniFi', severity: 'WARN', clientId: 'c2',
    clientName: 'Beta', title: 'WAN en failover', odooTicketId: 18342,
    detail: { kind: 'NETWORK', siteId: 's', siteName: 'S', deviceName: 'd', deviceModel: 'm', alertType: 'wan_failover', message: '', ongoing: true, closedTicketId: null },
  });
  const expirationActive = makeItem({
    id: 'EXPIRATION:c1:a', source: 'EXPIRATION', provider: 'Dominio', severity: 'WARN', title: 'Vence en 5 días',
    detail: expirationDetail(5),
  });
  const expirationUpcoming = makeItem({
    id: 'EXPIRATION:c3:b', source: 'EXPIRATION', provider: 'Garantía', severity: 'UPCOMING', clientId: 'c3',
    clientName: 'Gamma', title: 'Vence en 40 días', detail: expirationDetail(40),
  });

  const el = (): HTMLElement => fixture.nativeElement;

  async function setup(): Promise<void> {
    service = jasmine.createSpyObj('MonitoringService', ['getSource', 'createTicket', 'getBackupSnapshot', 'getBackupClient']);
    // Por defecto el snapshot falla y Backups cae a la lectura completa de siempre (getSource).
    service.getBackupSnapshot.and.returnValue(throwError(() => new Error('sin snapshot')));
    router = jasmine.createSpyObj('Router', ['navigate']);
    service.getSource.and.callFake(s => responses[s]);
    await TestBed.configureTestingModule({
      declarations: [MonitoringComponent, MonitoringItemRowComponent, MonitoringDrawerComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatButtonModule, MatButtonToggleModule,
        MatExpansionModule, MatFormFieldModule, MatInputModule, MatProgressSpinnerModule, MatChipsModule,
      ],
      providers: [
        { provide: MonitoringService, useValue: service },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role }) } },
        { provide: OdooUrlService, useValue: { ticketUrl: () => '' } },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(MonitoringComponent);
    component = fixture.componentInstance;
  }

  beforeEach(() => {
    role = 'ADMIN';
    queryParams = new BehaviorSubject(convertToParamMap({}));
    responses = {
      backup: of(result('BACKUP', [backup])),
      network: of(result('NETWORK', [network])),
      expiration: of(result('EXPIRATION', [expirationActive, expirationUpcoming])),
      prtg: of(result('PRTG', [])),
    };
  });

  it('pide las 4 fuentes en paralelo y renderiza a medida que llegan', async () => {
    const backup$ = new Subject<MonitoringSourceResult>();
    const network$ = new Subject<MonitoringSourceResult>();
    responses = {
      backup: backup$, network: network$, expiration: of(result('EXPIRATION', [expirationActive])), prtg: of(result('PRTG', [])),
    };
    await setup();
    fixture.detectChanges();

    expect(service.getSource.calls.allArgs()).toEqual([['backup'], ['network'], ['expiration'], ['prtg']]);
    expect(component.loading).toEqual({ BACKUP: true, NETWORK: true, EXPIRATION: false, PRTG: false });
    expect(component.items.map(i => i.id)).toEqual([expirationActive.id]);

    network$.next(result('NETWORK', [network]));
    network$.complete();
    fixture.detectChanges();
    expect(component.items.map(i => i.id).sort()).toEqual([expirationActive.id, network.id].sort());
    expect(component.loading.BACKUP).toBeTrue();
    expect(component.loading.NETWORK).toBeFalse();
  });

  it('si una fuente responde ok:false muestra "Sin lectura de Backups" y las demás se ven', async () => {
    responses['backup'] = of(result('BACKUP', [], false));
    await setup();
    fixture.detectChanges();

    expect(el().textContent).toContain('Sin lectura de Backups');
    expect(component.sourceErrors.BACKUP).toBe('boom');
    expect(el().textContent).toContain('WAN en failover');
    expect(el().textContent).not.toContain('Sin lectura de Red');
  });

  it('si una fuente da error HTTP muestra "Sin lectura de Red" y las demás se ven', async () => {
    responses['network'] = throwError(() => new Error('500'));
    await setup();
    fixture.detectChanges();

    expect(el().textContent).toContain('Sin lectura de Red');
    expect(el().textContent).toContain('Backup fallido');
    expect(component.loading.NETWORK).toBeFalse();
  });

  it('click en KPI Críticos aplica severity CRIT; segundo click la quita', async () => {
    await setup();
    fixture.detectChanges();
    const kpi = (): HTMLElement => el().querySelector('[data-kpi="crit"]') as HTMLElement;

    kpi().click();
    fixture.detectChanges();
    expect(component.filters.severity).toBe('CRIT');
    expect(component.filters.mode).toBe('active');

    kpi().click();
    fixture.detectChanges();
    expect(component.filters.severity).toBeNull();
  });

  it('no muestra KPIs Próximos ni Clientes OK', async () => {
    await setup();
    fixture.detectChanges();
    expect(el().querySelector('[data-kpi="upcoming"]')).toBeNull();
    expect(el().querySelector('[data-kpi="ok"]')).toBeNull();
  });

  it('KPI Sin ticket alterna onlyNoTicket', async () => {
    await setup();
    fixture.detectChanges();
    (el().querySelector('[data-kpi="noTicket"]') as HTMLElement).click();
    expect(component.filters.onlyNoTicket).toBeTrue();
    expect(component.visible.every(i => i.odooTicketId === null)).toBeTrue();
  });

  it('KPI Sin ticket es el único filtro de "sin ticket": no hay check en la toolbar', async () => {
    await setup();
    fixture.detectChanges();
    expect(el().querySelector('.toolbar mat-checkbox')).toBeNull();
  });

  describe('filtro de fuente por URL (?source=)', () => {
    it('?source=EXPIRATION abre filtrado solo en Vencimientos', async () => {
      queryParams.next(convertToParamMap({ source: 'EXPIRATION' }));
      await setup();
      fixture.detectChanges();

      expect(component.filters.sources).toEqual(['EXPIRATION']);
      expect(component.visible.length).toBeGreaterThan(0);
      expect(component.visible.every(i => i.source === 'EXPIRATION')).toBeTrue();
    });

    it('un ?source= desconocido se ignora y quedan todas las fuentes', async () => {
      queryParams.next(convertToParamMap({ source: 'FOO' }));
      await setup();
      fixture.detectChanges();

      expect(component.filters.sources).toEqual(['BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG']);
    });

    it('con la vista ya abierta, un ?source= nuevo (campana) aplica el filtro', async () => {
      await setup();
      fixture.detectChanges();
      expect(component.filters.sources).toEqual(['BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG']);

      queryParams.next(convertToParamMap({ source: 'EXPIRATION' }));

      expect(component.filters.sources).toEqual(['EXPIRATION']);
      expect(component.visible.every(i => i.source === 'EXPIRATION')).toBeTrue();
    });
  });

  it('?client= filtra por cliente; "limpiar" y la campana lo quitan', async () => {
    queryParams.next(convertToParamMap({ client: 'c1' }));
    await setup();
    fixture.detectChanges();
    expect(component.visible.length).toBeGreaterThan(0);
    expect(component.visible.every(i => i.clientId === 'c1')).toBeTrue();
    expect(component.hasExtraFilters).toBeTrue();

    component.resetFilters();
    expect(component.filters.clientId).toBeNull();

    queryParams.next(convertToParamMap({ client: 'c1' }));
    queryParams.next(convertToParamMap({ source: 'EXPIRATION' }));
    expect(component.filters.clientId).toBeNull();
    expect(component.filters.sources).toEqual(['EXPIRATION']);
  });

  describe('carga de Backups en dos etapas', () => {
    const c1Saved = makeItem({ id: 'BACKUP:c1:backup.stale', severity: 'WARN', detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: '2026-12-09T10:15:00Z' } });
    const c2Saved = makeItem({ id: 'BACKUP:c2:ok', clientId: 'c2', clientName: 'Beta', severity: 'OK' });
    const c1Live = makeItem({ id: 'BACKUP:c1:backup.failed', severity: 'CRIT' });
    let c1$: Subject<MonitoringSourceResult>;
    let c2$: Subject<MonitoringSourceResult>;

    beforeEach(async () => {
      await setup();
      c1$ = new Subject(); c2$ = new Subject();
      service.getBackupSnapshot.and.returnValue(of({ ...result('BACKUP', [c1Saved, c2Saved]), pendingClientIds: ['c1', 'c2'] }));
      service.getBackupClient.and.callFake(id => (id === 'c1' ? c1$ : c2$));
      fixture.detectChanges();
    });

    it('muestra al instante lo guardado y no hace la lectura completa', () => {
      expect(component.items.map(i => i.id)).toContain(c1Saved.id);
      expect(service.getSource).not.toHaveBeenCalledWith('backup');
      expect(service.getBackupClient.calls.allArgs()).toEqual([['c1'], ['c2']]);
      expect(component.loading.BACKUP).toBeTrue();
    });

    it('reemplaza cada cliente apenas llega su lectura en vivo y muestra el avance', () => {
      c1$.next(result('BACKUP', [c1Live])); c1$.complete();
      fixture.detectChanges();
      const ids = component.items.filter(i => i.source === 'BACKUP').map(i => i.id);
      expect(ids).toContain(c1Live.id);
      expect(ids).not.toContain(c1Saved.id);
      expect(ids).toContain(c2Saved.id);
      expect(component.loadingLabel).toContain('Backups 1/2');
      expect(el().querySelector('[data-testid="saved-at"]')?.textContent).toContain('guardado');

      c2$.next(result('BACKUP', [])); c2$.complete();
      expect(component.items.some(i => i.id === c2Saved.id)).toBeFalse();
      expect(component.loading.BACKUP).toBeFalse();
    });

    it('si la lectura en vivo de un cliente falla, conserva lo guardado de ese cliente', () => {
      c1$.error(new Error('timeout'));
      c2$.next(result('BACKUP', [], false)); c2$.complete();
      expect(component.items.map(i => i.id)).toContain(c1Saved.id);
      expect(component.items.map(i => i.id)).toContain(c2Saved.id);
      expect(component.loading.BACKUP).toBeFalse();
    });
  });

  it('si el snapshot falla, Backups usa la lectura completa', async () => {
    await setup();
    fixture.detectChanges();
    expect(service.getSource).toHaveBeenCalledWith('backup');
    expect(component.items.map(i => i.id)).toContain(backup.id);
  });

  it('al volver al módulo muestra lo último leído sin esperar a las fuentes', async () => {
    await setup();
    fixture.detectChanges();
    fixture.destroy();

    // Las fuentes ahora tardan: la segunda visita igual muestra lo que había.
    const never = new Subject<MonitoringSourceResult>();
    responses = { backup: never, network: never, expiration: never, prtg: never };
    service.getBackupSnapshot.and.returnValue(never as never);
    const again = TestBed.createComponent(MonitoringComponent);
    again.detectChanges();
    expect(again.componentInstance.items.map(i => i.id)).toContain(network.id);
    expect(again.componentInstance.items.map(i => i.id)).toContain(backup.id);
  });

  it('toggle Lista muestra columna Cliente', async () => {
    await setup();
    fixture.detectChanges();
    expect(el().querySelector('.lhead')).toBeNull();

    component.setView('list');
    fixture.detectChanges();
    expect(el().querySelector('.lhead')?.textContent).toContain('Cliente');
    expect(el().querySelector('.l-client')).toBeTruthy();
  });

  describe('vista Tarjetas', () => {
    const cards = (): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>('.ccard'));

    it('muestra una card por cliente, ordenadas por peor severidad, con color, fuentes y conteos', async () => {
      await setup();
      fixture.detectChanges();
      expect(cards().length).toBe(0);

      component.setView('cards');
      fixture.detectChanges();
      expect(el().querySelector('.client-list')).toBeNull();
      expect(cards().map(c => c.querySelector('.ccard__name')?.textContent?.trim())).toEqual(['Acme', 'Beta']);

      const acme = cards()[0];
      expect(acme.classList).toContain('sev-crit');
      expect(acme.querySelector('.ccard__srcs')?.textContent).toContain('Backups');
      expect(acme.querySelector('.ccard__srcs')?.textContent).toContain('Vencimientos');
      expect(acme.querySelector('.ccard__counts')?.textContent).toContain('1 crít');
      expect(acme.querySelector('.ccard__counts')?.textContent).toContain('1 adv');
      expect(acme.querySelector('.ccard__meta')?.textContent).toContain('2 sin ticket');

      expect(cards()[1].classList).toContain('sev-warn');
      expect(cards()[1].querySelector('.ccard__meta')?.textContent).toContain('todos con ticket');
    });

    it('click en una card abre el drawer con el peor ítem del cliente y la marca seleccionada', async () => {
      await setup();
      component.setView('cards');
      fixture.detectChanges();

      cards()[0].click();
      fixture.detectChanges();
      expect(component.selectedId).toBe(backup.id);
      expect(component.relatedItems.map(i => i.id)).toEqual([expirationActive.id]);
      expect(cards()[0].classList).toContain('ccard--selected');
      expect(cards()[1].classList).not.toContain('ccard--selected');

      // Elegir una señal relacionada en el drawer mantiene la card seleccionada
      component.onItemSelected(expirationActive);
      fixture.detectChanges();
      expect(cards()[0].classList).toContain('ccard--selected');
    });
  });

  it('sin resultados muestra el estado vacío "Nada pendiente con estos filtros."', async () => {
    responses = { backup: of(result('BACKUP', [])), network: of(result('NETWORK', [])), expiration: of(result('EXPIRATION', [])), prtg: of(result('PRTG', [])) };
    await setup();
    fixture.detectChanges();
    expect(el().querySelector('.empty')?.textContent).toContain('Nada pendiente con estos filtros.');
  });

  it('nota de horizonte visible solo en modo active con Vencimientos elegido', async () => {
    await setup();
    fixture.detectChanges();
    const note = (): string | null => el().querySelector('.footer-note')?.textContent ?? null;
    expect(note()).toContain('1 vencimientos fuera del umbral');

    component.setMode('upcoming');
    fixture.detectChanges();
    expect(note()).toBeNull();

    component.setMode('active');
    component.setSources(['BACKUP', 'NETWORK']);
    fixture.detectChanges();
    expect(note()).toBeNull();
  });

  it('oculta la nota de horizonte si no hay vencimientos fuera del umbral', async () => {
    responses['expiration'] = of(result('EXPIRATION', [expirationActive]));
    await setup();
    fixture.detectChanges();
    expect(el().querySelector('.footer-note')).toBeNull();
  });

  it('abre por defecto solo los grupos con peor severidad CRIT', async () => {
    await setup();
    fixture.detectChanges();
    const critGroup = component.groups.find(g => g.worst === 'CRIT')!;
    const warnGroup = component.groups.find(g => g.worst === 'WARN')!;
    expect(component.isGroupOpen(critGroup)).toBeTrue();
    expect(component.isGroupOpen(warnGroup)).toBeFalse();
  });

  it('click en una fila fija selectedId', async () => {
    await setup();
    fixture.detectChanges();
    component.onItemSelected(backup);
    expect(component.selectedId).toBe(backup.id);
  });

  it('un segundo refresh ignora la respuesta lenta del primero', async () => {
    const first$ = new Subject<MonitoringSourceResult>();
    const second$ = new Subject<MonitoringSourceResult>();
    responses = { backup: first$, network: of(result('NETWORK', [])), expiration: of(result('EXPIRATION', [])), prtg: of(result('PRTG', [])) };
    await setup();
    fixture.detectChanges();
    responses['backup'] = second$;
    component.refresh();

    second$.next(result('BACKUP', [backup]));
    first$.next(result('BACKUP', [makeItem({ id: 'BACKUP:stale:x', clientName: 'Vieja' })]));

    expect(component.items.map(i => i.id)).toEqual([backup.id]);
  });

  it('actualizar vuelve a pedir las fuentes de lectura simple', async () => {
    await setup();
    fixture.detectChanges();
    service.getSource.calls.reset();
    component.refresh();
    expect(service.getSource).toHaveBeenCalledTimes(4);
  });

  describe('drawer', () => {
    it('click en una fila abre el drawer; drawerClosed lo cierra', async () => {
      await setup();
      fixture.detectChanges();
      component.onItemSelected(backup);
      fixture.detectChanges();
      expect(el().querySelector('app-monitoring-drawer')).toBeTruthy();
      expect(el().querySelector('.drawer.open app-monitoring-drawer')).toBeTruthy();
      component.closeDrawer();
      fixture.detectChanges();
      expect(el().querySelector('app-monitoring-drawer')).toBeNull();
    });

    it('relatedItems son las otras señales del mismo cliente', async () => {
      await setup();
      fixture.detectChanges();
      component.onItemSelected(backup);
      expect(component.relatedItems.map(i => i.id)).toEqual([expirationActive.id]);
    });

    it('relatedItems se recalcula al cambiar la selección y al cerrar el drawer', async () => {
      await setup();
      fixture.detectChanges();
      component.onItemSelected(backup);
      const first = component.relatedItems;
      expect(component.relatedItems).toBe(first); // campo estable entre lecturas
      component.onItemSelected(network);
      expect(component.relatedItems).toEqual([]);
      component.closeDrawer();
      expect(component.relatedItems).toEqual([]);
    });

    it('sourceStale vuelve a pedir solo esa fuente', async () => {
      await setup();
      fixture.detectChanges();
      service.getSource.calls.reset();
      component.onSourceStale('BACKUP');
      expect(service.getSource).toHaveBeenCalledOnceWith('backup');
    });

    it('un ticket guardado en el store se refleja en la vista sin volver a pedir las fuentes', async () => {
      await setup();
      fixture.detectChanges();
      service.getSource.calls.reset();
      TestBed.inject(MonitoringStore).setTicket([backup.id], 999);
      expect(component.items.find(i => i.id === backup.id)?.odooTicketId).toBe(999);
      expect(component.kpis.noTicket).toBe(1);
      expect(service.getSource).not.toHaveBeenCalled();
    });
  });

  it('filtro de fuentes son chips coloreados por fuente y el click quita la fuente', async () => {
    await setup();
    fixture.detectChanges();
    const list = el().querySelector('[data-testid="sources"]') as HTMLElement;
    expect(list.tagName.toLowerCase()).toBe('mat-chip-listbox');
    const chips = Array.from(list.querySelectorAll('mat-chip-option')) as HTMLElement[];
    expect(chips.map(c => Array.from(c.classList).find(k => k.startsWith('src-chip--'))))
      .toEqual(['src-chip--bkp', 'src-chip--net', 'src-chip--exp', 'src-chip--prtg']);
    (chips[2].querySelector('.mdc-evolution-chip__action--primary') as HTMLElement).click();
    fixture.detectChanges();
    expect(component.filters.sources).toEqual(['BACKUP', 'NETWORK', 'PRTG']);
  });

  it('no ADMIN no ve el botón de configuración', async () => {
    role = 'TL';
    await setup();
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="config"]')).toBeNull();
  });

  it('ADMIN ve el botón de configuración solo con ícono y navega a /admin/monitoreo', async () => {
    await setup();
    fixture.detectChanges();
    const btn = el().querySelector('[data-testid="config"]') as HTMLElement;
    expect(btn).not.toBeNull();
    expect(btn.hasAttribute('mat-icon-button')).toBeTrue();
    expect(btn.textContent?.trim()).toBe('');
    btn.click();
    expect(router.navigate).toHaveBeenCalledWith(['/admin/monitoreo']);
    expect(el().querySelector('app-monitoring-config')).toBeNull();
  });

  describe('PRTG', () => {
    const prtgDetail: PrtgItemDetail = {
      kind: 'PRTG', level: 'sensor', probeObjid: 1, probeName: 'Probe', deviceObjid: 2, deviceName: 'SW', sensorObjid: 3,
      sensorName: 'Ping', group: null, message: 'Sin respuesta', lastValue: null, prtgUrl: null, acknowledged: false,
      muted: false, absorbed: [], absorbedItemIds: [], state: 'ACTIVE', recoveredAt: null,
    };
    const prtgItem = makeItem({
      id: 'PRTG:c8:sensor:3', source: 'PRTG', provider: 'PRTG', clientId: 'c8', clientName: 'Ypsilon',
      title: 'Ping caído', detail: prtgDetail,
    });
    const recovered = makeItem({
      id: 'PRTG:c9:sensor:4', source: 'PRTG', provider: 'PRTG', severity: 'OK', clientId: 'c9', clientName: 'Zeta',
      title: 'Ping recuperado', odooTicketId: 55, detail: { ...prtgDetail, state: 'RECOVERED' },
    });

    it('renderiza ítems PRTG y no cuenta los recuperados en KPIs', async () => {
      responses['prtg'] = of(result('PRTG', [prtgItem, recovered]));
      await setup();
      fixture.detectChanges();
      expect(el().textContent).toContain('Ypsilon');
      expect(el().textContent).toContain('Ping recuperado');
      expect(component.kpis.crit).toBe(2); // backup + PRTG activo; el recuperado no suma
    });

    it('?source=PRTG filtra en la fuente PRTG', async () => {
      queryParams = new BehaviorSubject(convertToParamMap({ source: 'PRTG' }));
      await setup();
      fixture.detectChanges();
      expect(component.filters.sources).toEqual(['PRTG']);
    });

    it('con PRTG caído muestra "PRTG no responde desde HH:MM" (CRIT) en vez de "Sin lectura"', async () => {
      responses['prtg'] = of({ ...result('PRTG', [], false), failingSince: '2026-12-08T07:41:00' });
      await setup();
      fixture.detectChanges();
      const banner = el().querySelector('[data-testid="prtg-down"]') as HTMLElement;
      expect(banner.textContent).toContain('PRTG no responde desde 07:41');
      expect(el().textContent).not.toContain('Sin lectura de PRTG');
    });

    it('error HTTP de PRTG también muestra el banner y no "Sin lectura de PRTG"', async () => {
      responses['prtg'] = throwError(() => new Error('500'));
      await setup();
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="prtg-down"]')).not.toBeNull();
      expect(el().textContent).not.toContain('Sin lectura de PRTG');
    });

    it('sin lectura previa el banner no dice "último leído"; con datos previos sí', async () => {
      responses['prtg'] = of({ ...result('PRTG', [], false), failingSince: '2026-12-08T07:41:00' });
      await setup();
      fixture.detectChanges();
      const note = (): string => el().querySelector('[data-testid="prtg-down-note"]')!.textContent!;
      expect(note()).not.toContain('último leído');
      responses['prtg'] = of(result('PRTG', [prtgItem]));
      component.refresh();
      responses['prtg'] = of({ ...result('PRTG', [], false), failingSince: '2026-12-08T07:41:00' });
      component.refresh();
      fixture.detectChanges();
      expect(note()).toContain('último leído');
    });

    it('sin fallo no hay aviso de PRTG', async () => {
      await setup();
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="prtg-down"]')).toBeNull();
    });

    it('refresca PRTG cada 60 s y deja de hacerlo al destruir el componente', fakeAsync(() => {
      void setup().then(() => undefined);
      tick();
      fixture.detectChanges();
      service.getSource.calls.reset();
      tick(60_000);
      expect(service.getSource.calls.allArgs()).toEqual([['prtg']]);
      tick(60_000);
      expect(service.getSource).toHaveBeenCalledTimes(2);
      fixture.destroy();
      tick(120_000);
      expect(service.getSource).toHaveBeenCalledTimes(2);
      discardPeriodicTasks();
    }));
  });
});
