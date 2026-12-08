import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { MonitoringComponent } from './monitoring.component';
import { MonitoringDrawerComponent } from './components/monitoring-drawer/monitoring-drawer.component';
import { MonitoringItemRowComponent } from './components/monitoring-item-row/monitoring-item-row.component';
import { OdooUrlService } from '../../core/services/odoo-url.service';
import { AuthService } from '../../core/services/auth.service';
import { MonitoringService } from '../../core/services/monitoring.service';
import { MonitoringItem, MonitoringSource, MonitoringSourceResult } from '../../core/models/monitoring.models';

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

  const backup = makeItem();
  const network = makeItem({
    id: 'NETWORK:c2:wan', source: 'NETWORK', provider: 'UniFi', severity: 'WARN', clientId: 'c2',
    clientName: 'Beta', title: 'WAN en failover', odooTicketId: 18342,
    detail: { kind: 'NETWORK', siteId: 's', siteName: 'S', deviceName: 'd', deviceModel: 'm', alertType: 'wan_failover', message: '' },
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
    service = jasmine.createSpyObj('MonitoringService', ['getSource', 'createTicket']);
    router = jasmine.createSpyObj('Router', ['navigate']);
    service.getSource.and.callFake(s => responses[s]);
    await TestBed.configureTestingModule({
      declarations: [MonitoringComponent, MonitoringItemRowComponent, MonitoringDrawerComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatButtonModule, MatButtonToggleModule, MatCheckboxModule,
        MatExpansionModule, MatFormFieldModule, MatInputModule, MatProgressSpinnerModule, MatChipsModule,
      ],
      providers: [
        { provide: MonitoringService, useValue: service },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role }) } },
        { provide: OdooUrlService, useValue: { ticketUrl: () => '' } },
        { provide: Router, useValue: router },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(MonitoringComponent);
    component = fixture.componentInstance;
  }

  beforeEach(() => {
    role = 'ADMIN';
    responses = {
      backup: of(result('BACKUP', [backup])),
      network: of(result('NETWORK', [network])),
      expiration: of(result('EXPIRATION', [expirationActive, expirationUpcoming])),
    };
  });

  it('pide las 3 fuentes en paralelo y renderiza a medida que llegan', async () => {
    const backup$ = new Subject<MonitoringSourceResult>();
    const network$ = new Subject<MonitoringSourceResult>();
    responses = { backup: backup$, network: network$, expiration: of(result('EXPIRATION', [expirationActive])) };
    await setup();
    fixture.detectChanges();

    expect(service.getSource.calls.allArgs()).toEqual([['backup'], ['network'], ['expiration']]);
    expect(component.loading).toEqual({ BACKUP: true, NETWORK: true, EXPIRATION: false });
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

  it('toggle Lista muestra columna Cliente', async () => {
    await setup();
    fixture.detectChanges();
    expect(el().querySelector('.lhead')).toBeNull();

    component.setView('list');
    fixture.detectChanges();
    expect(el().querySelector('.lhead')?.textContent).toContain('Cliente');
    expect(el().querySelector('.l-client')).toBeTruthy();
  });

  it('sin resultados muestra el estado vacío "Nada pendiente con estos filtros."', async () => {
    responses = { backup: of(result('BACKUP', [])), network: of(result('NETWORK', [])), expiration: of(result('EXPIRATION', [])) };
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
    responses = { backup: first$, network: of(result('NETWORK', [])), expiration: of(result('EXPIRATION', [])) };
    await setup();
    fixture.detectChanges();
    responses['backup'] = second$;
    component.refresh();

    second$.next(result('BACKUP', [backup]));
    first$.next(result('BACKUP', [makeItem({ id: 'BACKUP:stale:x', clientName: 'Vieja' })]));

    expect(component.items.map(i => i.id)).toEqual([backup.id]);
  });

  it('actualizar vuelve a pedir las 3 fuentes', async () => {
    await setup();
    fixture.detectChanges();
    service.getSource.calls.reset();
    component.refresh();
    expect(service.getSource).toHaveBeenCalledTimes(3);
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

    it('onTicketCreated actualiza items[idx] sin volver a pedir las fuentes', async () => {
      await setup();
      fixture.detectChanges();
      service.getSource.calls.reset();
      component.onTicketCreated({ itemId: backup.id, odooTicketId: 999 });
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
      .toEqual(['src-chip--bkp', 'src-chip--net', 'src-chip--exp']);
    (chips[2].querySelector('.mdc-evolution-chip__action--primary') as HTMLElement).click();
    fixture.detectChanges();
    expect(component.filters.sources).toEqual(['BACKUP', 'NETWORK']);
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
});
