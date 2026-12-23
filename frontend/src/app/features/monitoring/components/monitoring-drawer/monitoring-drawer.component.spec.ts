import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { Subject, of, throwError } from 'rxjs';
import { By } from '@angular/platform-browser';
import { BackupJobsTableComponent } from '../../../../shared/components/backup-jobs-table/backup-jobs-table.component';
import { DrawerShellComponent } from '../../../../shared/components/drawer-shell/drawer-shell.component';
import { CardShellComponent } from '../../../../shared/components/card-shell/card-shell.component';
import { MonitoringDrawerComponent } from './monitoring-drawer.component';
import { MonitoringService } from '../../../../core/services/monitoring.service';
import { OdooUrlService } from '../../../../core/services/odoo-url.service';
import { CreateTicketResult, MonitoringItem, NetworkItemDetail } from '../../../../core/models/monitoring.models';
import { MonitoringStore } from '../../../../core/services/monitoring-store.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';

function makeItem(overrides: Partial<MonitoringItem> = {}): MonitoringItem {
  return {
    id: 'BACKUP:c1:failed', source: 'BACKUP', signalKey: 'failed', provider: 'Veeam', severity: 'CRIT',
    clientId: 'c1', clientName: 'Acme', title: 'Backup fallido', subtitle: 'FS', count: 1, since: null,
    odooTicketId: null,
    detail: { kind: 'BACKUP', jobs: [], affectedJobIds: ['j1'], lastReadAt: '2026-12-08T07:00:00Z' },
    ...overrides,
  };
}

describe('MonitoringDrawerComponent', () => {
  let fixture: ComponentFixture<MonitoringDrawerComponent>;
  let component: MonitoringDrawerComponent;
  let service: jasmine.SpyObj<MonitoringService>;
  let toast: jasmine.SpyObj<ToastService>;
  let store: jasmine.SpyObj<MonitoringStore>;
  const el = (): HTMLElement => fixture.nativeElement;
  const ticketBtn = (): HTMLButtonElement | null => el().querySelector('[data-testid="open-ticket"]');

  function render(item: MonitoringItem, related: MonitoringItem[] = []): void {
    fixture = TestBed.createComponent(MonitoringDrawerComponent);
    component = fixture.componentInstance;
    component.item = item;
    component.related = related;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj('MonitoringService', ['createTicket']);
    toast = jasmine.createSpyObj('ToastService', ['ok', 'error']);
    store = jasmine.createSpyObj('MonitoringStore', ['setTicket']);
    await TestBed.configureTestingModule({
      declarations: [MonitoringDrawerComponent, BackupJobsTableComponent, DrawerShellComponent, CardShellComponent],
      imports: [NoopAnimationsModule, MatButtonModule],
      providers: [
        { provide: MonitoringService, useValue: service },
        { provide: OdooUrlService, useValue: { ticketUrl: (id: number) => `https://odoo/t/${id}` } },
        { provide: ToastService, useValue: toast },
        { provide: MonitoringStore, useValue: store },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  it('header fila 1: ícono + nombre del cliente (patrón Mis Tareas)', () => {
    render(makeItem());
    const top = el().querySelector('.d-hdr__top') as HTMLElement;
    expect(top.querySelector('.d-icon')).not.toBeNull();
    expect(top.querySelector('.d-client')?.textContent?.trim()).toBe('Acme');
  });

  it('header fila 2: badges de fuente y estado, y link al ticket cuando lo hay', () => {
    render(makeItem({ odooTicketId: 18342 }));
    const meta = el().querySelector('.d-meta') as HTMLElement;
    expect(meta.querySelector('[data-testid="meta-source"]')?.textContent?.trim()).toBe('Veeam');
    expect(meta.querySelector('[data-testid="meta-severity"]')?.textContent?.trim()).toBe('Crítico');
    expect((meta.querySelector('a.d-odoo-link') as HTMLAnchorElement).href).toBe('https://odoo/t/18342');
  });

  it('sin ticket no hay link en el header', () => {
    render(makeItem());
    expect(el().querySelector('.d-meta a.d-odoo-link')).toBeNull();
  });

  it('el título del ítem se muestra en la sección Estado', () => {
    render(makeItem());
    expect(el().querySelector('[data-testid="state-section"]')?.textContent).toContain('Backup fallido');
  });

  it('la ficha de estado toma el color de la severidad', () => {
    render(makeItem());
    expect(el().querySelector('[data-testid="state-section"] .cs')?.classList).toContain('cs--crit');
    render(makeItem({ severity: 'WARN' }));
    expect(el().querySelector('[data-testid="state-section"] .cs')?.classList).toContain('cs--warn');
  });

  it('la ficha separa la señal (título) del detalle (subtítulo)', () => {
    render(makeItem({ title: 'Job sin ejecutar > 48 h', subtitle: 'IIS2 — sin correr hace más de 48 h' }));
    const card = el().querySelector('[data-testid="state-section"] .cs') as HTMLElement;
    expect(card.querySelector('.cs-name')?.textContent?.trim()).toBe('Job sin ejecutar > 48 h');
    expect(card.querySelector('.cs-sub')?.textContent?.trim()).toBe('IIS2 — sin correr hace más de 48 h');
  });

  it('el drawer agranda 2 px las fuentes vía --fs-bump (incluye componentes compartidos)', () => {
    render(makeItem());
    expect(getComputedStyle(el()).getPropertyValue('--fs-bump').trim()).toBe('2px');
  });

  it('usa el mismo esqueleto de drawer que Mis Tareas', () => {
    render(makeItem());
    expect(fixture.debugElement.query(By.directive(DrawerShellComponent))).toBeTruthy();
  });

  it('BACKUP muestra los jobs con el diseño del mantenimiento Veeam (pills de resumen arriba)', () => {
    const job = { provider: 'VEEAM', jobId: 'j1', jobName: 'FS', jobType: 'Backup', isRunning: false,
      lastResult: 'Failed', lastMessage: null, lastRunAt: null, hoursAgo: 1, isStale: false } as const;
    render(makeItem({ detail: { kind: 'BACKUP', jobs: [job], affectedJobIds: ['j1'], lastReadAt: '2026-12-08T07:00:00Z' } }));
    const table = fixture.debugElement.query(By.directive(BackupJobsTableComponent));
    expect((table.componentInstance as BackupJobsTableComponent).showSummary).toBeTrue();
    expect(el().querySelectorAll('.sr-row.st-no').length).toBe(1);
  });

  it('BACKUP sin jobs muestra el detalle en vez de la lista', () => {
    render(makeItem());
    expect(fixture.debugElement.query(By.directive(BackupJobsTableComponent))).toBeNull();
    expect(el().querySelector('.msg')?.textContent).toContain('FS');
  });

  it('NETWORK no muestra jobs', () => {
    render(makeItem({
      source: 'NETWORK', provider: 'UniFi',
      detail: { kind: 'NETWORK', siteId: 's', siteName: 'S', deviceName: 'd', deviceModel: 'm', alertType: 'wan_down', message: '', ongoing: true, closedTicketId: null },
    }));
    expect(fixture.debugElement.query(By.directive(BackupJobsTableComponent))).toBeNull();
  });

  it('las acciones van en el footer, como en Mis Tareas', () => {
    render(makeItem());
    const footer = el().querySelector('.d-footer') as HTMLElement;
    expect(footer.querySelector('[data-testid="open-ticket"]')).not.toBeNull();
    expect(footer.querySelector('[data-testid="footer-close"]')?.textContent?.trim()).toBe('Cerrar');
    render(makeItem({ odooTicketId: 18342 }));
    expect(el().querySelector('.d-footer a[data-testid="odoo-link"]')).not.toBeNull();
  });

  it('activo sin ticket muestra botón "Abrir ticket"', () => {
    render(makeItem());
    expect(ticketBtn()?.textContent).toContain('Abrir ticket');
  });

  it('OK/UPCOMING no muestra la sección ticket', () => {
    render(makeItem({ severity: 'OK' }));
    expect(el().querySelector('[data-testid="ticket-section"]')).toBeNull();
    render(makeItem({ severity: 'UPCOMING' }));
    expect(el().querySelector('[data-testid="ticket-section"]')).toBeNull();
  });

  it('con ticket muestra número y link "Ver en Odoo"', () => {
    render(makeItem({ odooTicketId: 18342 }));
    expect(ticketBtn()).toBeNull();
    expect(el().querySelector('[data-testid="ticket-section"]')?.textContent).toContain('#18342');
    expect((el().querySelector('a[data-testid="odoo-link"]') as HTMLAnchorElement).href).toBe('https://odoo/t/18342');
  });

  it('click en Abrir ticket llama createTicket una vez, muestra "Abriendo ticket…" con spinner hasta la respuesta', () => {
    const res$ = new Subject<CreateTicketResult>();
    service.createTicket.and.returnValue(res$);
    render(makeItem());

    ticketBtn()!.click();
    fixture.detectChanges();
    expect(ticketBtn()!.disabled).toBeTrue();
    expect(ticketBtn()!.textContent).toContain('Abriendo ticket…');
    expect(ticketBtn()!.querySelector('mat-progress-spinner')).not.toBeNull();
    ticketBtn()!.click();
    component.openTicket();
    expect(service.createTicket).toHaveBeenCalledTimes(1);
    expect(service.createTicket).toHaveBeenCalledWith('BACKUP:c1:failed');
  });

  it('al crear el ticket lo guarda en el store y avisa con toast ok + link a Odoo', () => {
    const res$ = new Subject<CreateTicketResult>();
    service.createTicket.and.returnValue(res$);
    render(makeItem());
    component.openTicket();

    res$.next({ odooTicketId: 7866, itemIds: ['BACKUP:c1:failed'], joined: false });
    res$.complete();
    expect(store.setTicket).toHaveBeenCalledWith(['BACKUP:c1:failed'], 7866);
    expect(toast.ok).toHaveBeenCalledWith('Ticket creado · Acme', { label: '#07866', url: 'https://odoo/t/7866' });
  });

  describe('Red: tickets agrupados', () => {
    const netItem = (detail: Partial<NetworkItemDetail> = {}, over: Partial<MonitoringItem> = {}) => makeItem({
      id: 'NETWORK:a1', source: 'NETWORK', signalKey: 'network.device_offline', provider: 'UniFi', severity: 'WARN',
      detail: {
        kind: 'NETWORK', siteId: 's1', siteName: 'Sede', deviceName: 'AP1', deviceModel: 'U6', alertType: 'device_offline',
        message: 'offline', ongoing: true, closedTicketId: null, ...detail,
      },
      ...over,
    });

    it('ticket agrupado: guarda el número en todos los ítems y avisa con la cantidad de alertas', () => {
      service.createTicket.and.returnValue(of({ odooTicketId: 50, itemIds: ['NETWORK:a1', 'NETWORK:a2', 'NETWORK:a3'], joined: false }));
      render(netItem());
      component.openTicket();
      expect(store.setTicket).toHaveBeenCalledWith(['NETWORK:a1', 'NETWORK:a2', 'NETWORK:a3'], 50);
      expect(toast.ok).toHaveBeenCalledWith('Ticket creado · Acme (3 alertas)', { label: '#00050', url: 'https://odoo/t/50' });
    });

    it('sumado a un ticket abierto: avisa "Sumado al ticket"', () => {
      service.createTicket.and.returnValue(of({ odooTicketId: 50, itemIds: ['NETWORK:a1'], joined: true }));
      render(netItem());
      component.openTicket();
      expect(toast.ok).toHaveBeenCalledWith('Sumado al ticket #00050', { label: '#00050', url: 'https://odoo/t/50' });
    });

    it('ticket cerrado en Odoo con la alerta activa: marca con link', () => {
      render(netItem({ closedTicketId: 123 }));
      const mark = el().querySelector('[data-testid="net-ticket-closed"]') as HTMLAnchorElement;
      expect(mark.textContent?.trim()).toBe('Ticket #00123 cerrado · sigue offline');
      expect(mark.href).toBe('https://odoo/t/123');
    });

    it('sin ticket cerrado no hay marca', () => {
      render(netItem());
      expect(el().querySelector('[data-testid="net-ticket-closed"]')).toBeNull();
    });

    it('WAN ya recuperada: estado "Recuperada"', () => {
      render(netItem({ alertType: 'wan_down', ongoing: false }, { signalKey: 'network.wan_down', severity: 'CRIT' }));
      expect(el().querySelector('[data-testid="net-state"]')?.textContent?.trim()).toBe('Recuperada');
    });

    it('en curso no muestra estado', () => {
      render(netItem());
      expect(el().querySelector('[data-testid="net-state"]')).toBeNull();
    });
  });

  it('si el drawer se cerró mientras creaba, igual guarda el ticket y avisa', () => {
    const res$ = new Subject<CreateTicketResult>();
    service.createTicket.and.returnValue(res$);
    render(makeItem());
    component.openTicket();
    fixture.destroy();

    res$.next({ odooTicketId: 12, itemIds: ['BACKUP:c1:failed'], joined: false });
    res$.complete();
    expect(store.setTicket).toHaveBeenCalledWith(['BACKUP:c1:failed'], 12);
    expect(toast.ok).toHaveBeenCalled();
  });

  for (const status of [409, 400]) {
    it(`error ${status} muestra el mensaje del backend en un toast de error y rehabilita el botón`, () => {
      service.createTicket.and.returnValue(
        throwError(() => new HttpErrorResponse({ status, error: { message: 'Mensaje del backend' } })),
      );
      render(makeItem());
      ticketBtn()!.click();
      fixture.detectChanges();
      expect(toast.error).toHaveBeenCalledWith('Mensaje del backend');
      expect(ticketBtn()!.disabled).toBeFalse();
    });
  }

  it('409 emite sourceStale con la fuente del ítem; 400 no', () => {
    const stale: string[] = [];
    service.createTicket.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'ya tiene' } })),
    );
    render(makeItem());
    component.sourceStale.subscribe(s => stale.push(s));
    component.openTicket();
    expect(stale).toEqual(['BACKUP']);
    stale.length = 0;
    service.createTicket.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'x' } })),
    );
    component.openTicket();
    expect(stale).toEqual([]);
  });

  it('error sin mensaje usa un texto genérico', () => {
    service.createTicket.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    render(makeItem());
    component.openTicket();
    expect(toast.error).toHaveBeenCalledWith('No se pudo abrir el ticket');
  });

  it('Escape emite drawerClosed', () => {
    render(makeItem());
    let closed = 0;
    component.drawerClosed.subscribe(() => closed++);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closed).toBe(1);
  });

  it('Escape dentro de un input no cierra el drawer', () => {
    render(makeItem());
    let closed = 0;
    component.drawerClosed.subscribe(() => closed++);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    input.remove();
    expect(closed).toBe(0);
  });

  it('al cambiar a otro ítem se resetea creating', () => {
    service.createTicket.and.returnValue(new Subject<CreateTicketResult>());
    render(makeItem());
    component.openTicket();
    expect(component.creating).toBeTrue();
    const other = makeItem({ id: 'BACKUP:c2:failed' });
    fixture.componentRef.setInput('item', other);
    fixture.detectChanges();
    expect(component.creating).toBeFalse();
  });

  it('botón cerrar emite drawerClosed', () => {
    render(makeItem());
    let closed = 0;
    component.drawerClosed.subscribe(() => closed++);
    (el().querySelector('[data-testid="close"]') as HTMLElement).click();
    expect(closed).toBe(1);
  });

  it('BACKUP muestra la tabla de jobs con los afectados resaltados', () => {
    const job = { provider: 'VEEAM', jobId: 'j1', jobName: 'FS', jobType: 'Backup', isRunning: false,
      lastResult: 'Failed', lastMessage: null, lastRunAt: null, hoursAgo: 1, isStale: false } as const;
    render(makeItem({ detail: { kind: 'BACKUP', jobs: [job], affectedJobIds: ['j1'], lastReadAt: '2026-12-08T07:00:00Z' } }));
    const table = fixture.debugElement.query(By.directive(BackupJobsTableComponent));
    expect(table).toBeTruthy();
    expect((table.componentInstance as BackupJobsTableComponent).highlightJobIds).toEqual(['j1']);
  });

  it('NETWORK muestra site, equipo, modelo, tipo y mensaje', () => {
    render(makeItem({
      source: 'NETWORK', provider: 'UniFi',
      detail: { kind: 'NETWORK', siteId: 's', siteName: 'Central', deviceName: 'GW-1', deviceModel: 'UDM Pro', alertType: 'wan_down', message: 'WAN caída', ongoing: true, closedTicketId: null },
    }));
    const text = el().textContent!;
    for (const t of ['Central', 'GW-1', 'UDM Pro', 'wan_down', 'WAN caída']) expect(text).toContain(t);
    expect(text).toContain('vuelva a estar online');
  });

  it('EXPIRATION muestra ítem, vence, días y umbral', () => {
    render(makeItem({
      source: 'EXPIRATION', provider: 'Dominio', severity: 'WARN',
      detail: { kind: 'EXPIRATION', type: 'domain', itemName: 'acme.com', expireDate: '2026-12-20', daysUntil: 12, thresholdDays: 15 },
    }));
    const text = el().textContent!;
    for (const t of ['acme.com', '20/12/2026', '12', '15 días']) expect(text).toContain(t);
    expect(text).toContain('InfraDoc registre la renovación o la revisión');
  });

  it('"Se resuelve solo cuando" solo aparece en ítems activos', () => {
    render(makeItem());
    expect(el().textContent).toContain('próxima ejecución termine OK');
    render(makeItem({ severity: 'OK' }));
    expect(el().textContent).not.toContain('Se resuelve');
  });

  it('lista "Más de {cliente}" y emite relatedSelected al click', () => {
    const other = makeItem({ id: 'NETWORK:c1:x', source: 'NETWORK', title: 'WAN caída', severity: 'WARN' });
    render(makeItem(), [other]);
    expect(el().textContent).toContain('Más de Acme');
    const emitted: MonitoringItem[] = [];
    component.relatedSelected.subscribe(i => emitted.push(i));
    (el().querySelector('[data-testid="related-row"]') as HTMLElement).click();
    expect(emitted).toEqual([other]);
  });

  it('sin relacionados no muestra la sección', () => {
    render(makeItem(), []);
    expect(el().textContent).not.toContain('Más de');
  });

  describe('PRTG', () => {
    const prtgItem = (severity: MonitoringItem['severity'], state: 'ACTIVE' | 'RECOVERED', o: Partial<MonitoringItem> = {}): MonitoringItem =>
      makeItem({
        id: 'PRTG:c1:sensor:3', source: 'PRTG', provider: 'PRTG', severity, title: 'Ping caído', odooTicketId: null,
        detail: {
          kind: 'PRTG', level: 'sensor', probeObjid: 1, probeName: 'P', deviceObjid: 2, deviceName: 'D', sensorObjid: 3,
          sensorName: 'S', group: null, message: 'down', lastValue: null, prtgUrl: null, acknowledged: false, muted: false,
          absorbed: [], absorbedItemIds: [], state, recoveredAt: null,
        },
        ...o,
      });

    it('renderiza el detalle de PRTG en su componente', () => {
      render(prtgItem('CRIT', 'ACTIVE'));
      expect(el().querySelector('app-prtg-item-detail')).not.toBeNull();
      expect(el().querySelector('[data-testid="meta-source"]')?.textContent?.trim()).toBe('PRTG');
    });

    it('recuperado con ticket abierto: badge "Recuperado", estado ok y sección de ticket visible', () => {
      render(prtgItem('OK', 'RECOVERED', { odooTicketId: 77 }));
      expect(el().querySelector('[data-testid="meta-severity"]')?.textContent?.trim()).toBe('Recuperado');
      expect(el().querySelector('[data-testid="ticket-section"]')).not.toBeNull();
      expect(component.cardState).toBe('ok');
    });

    it('PRTG activo ofrece "Abrir ticket"', () => {
      render(prtgItem('CRIT', 'ACTIVE'));
      expect(ticketBtn()).not.toBeNull();
    });

    it('recuperado no ofrece "Abrir ticket"', () => {
      render(prtgItem('OK', 'RECOVERED', { odooTicketId: 77 }));
      expect(ticketBtn()).toBeNull();
    });
  });
});
