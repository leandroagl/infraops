import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSelectModule } from '@angular/material/select';
import { FormsModule } from '@angular/forms';
import { BehaviorSubject, of, NEVER, Subject, throwError } from 'rxjs';
import { ClientsListComponent } from './clients-list.component';
import { ClientsService } from '../../../core/services/clients.service';
import { AuthService } from '../../../core/services/auth.service';
import { TasksService } from '../../../core/services/tasks.service';
import { MonitoringState, MonitoringStore } from '../../../core/services/monitoring-store.service';
import { MonitoringItem } from '../../../core/models/monitoring.models';
import { Task } from '../../../core/models/task.models';
import { Client, ClientSubscriptionHours, hoursBarState } from '../../../core/models/client.models';

const mockAuthService = { getCurrentUser: () => ({ role: 'ADMIN' }) } as unknown as AuthService;

const makeClient = (override: Partial<Client> = {}): Client => ({
  id: 'c1', name: 'ACME Corp', primaryAddress: null, isActive: true, createdAt: '2026-01-01', ...override,
});

@Component({
    selector: 'app-client-drawer', template: '{{ client.name }}', standalone: false,
    changeDetection: ChangeDetectionStrategy.Eager,
})
class ClientDrawerStubComponent {
  @Input() client!: Client;
  @Input() zone: unknown;
  @Input() tasks: unknown;
  @Input() tasksError: unknown;
  @Input() alerts: MonitoringItem[] = [];
  @Input() alertsReady: unknown;
  @Input() alertsFailed: unknown;
  @Input() period: unknown;
  @Output() drawerClosed = new EventEmitter<void>();
}

const monitoringState = (o: Partial<MonitoringState> = {}): MonitoringState => ({
  items: [], loading: { BACKUP: false, NETWORK: false, EXPIRATION: false, PRTG: false }, sourceErrors: {},
  backupProgress: null, backupSavedAt: null, prtgFailingSince: null, prtgHasData: true, backupFailedClientIds: [], prtgPending: false, ...o,
});
let monitoring$: BehaviorSubject<MonitoringState>;
let storeOpenSpy: jasmine.Spy;
let getTasksSpy: jasmine.Spy;
const attentionProviders = () => {
  monitoring$ = new BehaviorSubject(monitoringState());
  storeOpenSpy = jasmine.createSpy('open');
  getTasksSpy = jasmine.createSpy('getAll').and.returnValue(of([]));
  return [
    { provide: TasksService, useValue: { getAll: getTasksSpy } },
    { provide: MonitoringStore, useValue: { state$: monitoring$, open: storeOpenSpy } },
  ];
};

const MATERIAL_IMPORTS = [
  NoopAnimationsModule,
  RouterTestingModule,
  FormsModule,
  MatProgressBarModule,
  MatFormFieldModule,
  MatInputModule,
  MatButtonModule,
  MatIconModule,
  MatTooltipModule,
  MatSelectModule,
];

async function buildFixture(
  getAll: jasmine.Spy,
  getSubscriptionHours: jasmine.Spy,
  getActiveServices?: jasmine.Spy,
): Promise<ComponentFixture<ClientsListComponent>> {
  const svc = {
    getAll,
    getSubscriptionHours,
    getActiveServices: getActiveServices ?? jasmine.createSpy('getActiveServices').and.returnValue(of([])),
  } as unknown as ClientsService;
  await TestBed.configureTestingModule({
    declarations: [ClientsListComponent, ClientDrawerStubComponent],
    imports: MATERIAL_IMPORTS,
    providers: [
      { provide: ClientsService, useValue: svc },
      { provide: AuthService, useValue: mockAuthService },
      ...attentionProviders(),
    ],
  }).compileComponents();
  const f = TestBed.createComponent(ClientsListComponent);
  f.detectChanges();
  return f;
}

describe('hoursBarState', () => {
  it('retorna crit cuando pct < 15 (0%)', () => expect(hoursBarState(0)).toBe('crit'));
  it('retorna crit cuando pct es 14', () => expect(hoursBarState(14)).toBe('crit'));
  it('retorna warn en el límite exacto 15%', () => expect(hoursBarState(15)).toBe('warn'));
  it('retorna warn en el rango 15-49%', () => expect(hoursBarState(40)).toBe('warn'));
  it('retorna ok en el límite 50%', () => expect(hoursBarState(50)).toBe('ok'));
  it('retorna ok en el rango 50-100%', () => expect(hoursBarState(75)).toBe('ok'));
  it('retorna ok en 100%', () => expect(hoursBarState(100)).toBe('ok'));
  it('retorna warn cuando excede 100% (excedente)', () => expect(hoursBarState(112)).toBe('warn'));
});

describe('ClientsListComponent', () => {
  // Fecha fija: 15/12/2026. Se espera 15/31 (48 %) de lo contratado.
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 15, 12));
  });
  afterEach(() => jasmine.clock().uninstall());

  let component: ClientsListComponent;
  let fixture: ComponentFixture<ClientsListComponent>;
  let getAllSpy: jasmine.Spy;
  let getHoursSpy: jasmine.Spy;
  let getActiveServicesSpy: jasmine.Spy;

  beforeEach(async () => {
    getAllSpy = jasmine.createSpy('getAll').and.returnValue(of([]));
    getHoursSpy = jasmine.createSpy('getSubscriptionHours').and.returnValue(of([]));
    getActiveServicesSpy = jasmine.createSpy('getActiveServices').and.returnValue(of([]));

    await TestBed.configureTestingModule({
      declarations: [ClientsListComponent, ClientDrawerStubComponent],
      imports: MATERIAL_IMPORTS,
      providers: [
        { provide: ClientsService, useValue: { getAll: getAllSpy, getSubscriptionHours: getHoursSpy, getActiveServices: getActiveServicesSpy } },
        { provide: AuthService, useValue: mockAuthService },
      ...attentionProviders(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ClientsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('lanza getAll, getSubscriptionHours y getActiveServices en paralelo al inicializar', () => {
    expect(getAllSpy).toHaveBeenCalledTimes(1);
    expect(getHoursSpy).toHaveBeenCalledTimes(1);
    expect(getActiveServicesSpy).toHaveBeenCalledTimes(1);
  });

  it('filtra clientes inactivos y popula allClients', async () => {
    TestBed.resetTestingModule();
    const clients = [makeClient({ id: 'c1', isActive: true }), makeClient({ id: 'c2', isActive: false })];
    const spy1 = jasmine.createSpy('getAll').and.returnValue(of(clients));
    const spy2 = jasmine.createSpy('getSubscriptionHours').and.returnValue(NEVER);
    const f = await buildFixture(spy1, spy2);

    expect(f.componentInstance.allClients).toHaveSize(1);
    expect(f.componentInstance.allClients[0].id).toBe('c1');
  });

  it('hours es undefined (skeleton) antes de que lleguen las horas', async () => {
    TestBed.resetTestingModule();
    const spy1 = jasmine.createSpy('getAll').and.returnValue(of([makeClient()]));
    const spy2 = jasmine.createSpy('getSubscriptionHours').and.returnValue(NEVER);
    const f = await buildFixture(spy1, spy2);

    expect(f.componentInstance.allClients[0].hours).toBeUndefined();
  });

  it('mergea horas sin volver a llamar getAll', async () => {
    TestBed.resetTestingModule();
    const hours: ClientSubscriptionHours[] = [
      { clientId: 'c1', contracted: 20, delivered: 8, available: 12 },
    ];
    const spy1 = jasmine.createSpy('getAll').and.returnValue(of([makeClient()]));
    const spy2 = jasmine.createSpy('getSubscriptionHours').and.returnValue(of(hours));
    const f = await buildFixture(spy1, spy2);

    expect(f.componentInstance.allClients[0].hours).toEqual(hours[0]);
    expect(spy1).toHaveBeenCalledTimes(1);
  });

  it('no pisa las horas cuando subscription-hours resuelve antes que getAll (race condition)', async () => {
    TestBed.resetTestingModule();
    const hours: ClientSubscriptionHours[] = [
      { clientId: 'c1', contracted: 20, delivered: 8, available: 12 },
    ];
    const clients$ = new Subject<Client[]>();
    const hours$ = new Subject<ClientSubscriptionHours[]>();
    const spy1 = jasmine.createSpy('getAll').and.returnValue(clients$.asObservable());
    const spy2 = jasmine.createSpy('getSubscriptionHours').and.returnValue(hours$.asObservable());
    const f = await buildFixture(spy1, spy2);

    // Las horas llegan primero (el navegador podría recibir la respuesta más chica antes)
    hours$.next(hours);
    // getAll llega después
    clients$.next([makeClient()]);

    expect(f.componentInstance.allClients[0].hours).toEqual(hours[0]);
  });

  describe('month state', () => {
    it('inicializa selectedMonth y selectedYear con el mes y año actuales', () => {
      const now = new Date();
      expect(component.selectedMonth).toBe(now.getMonth() + 1);
      expect(component.selectedYear).toBe(now.getFullYear());
    });

    it('monthLabel retorna el nombre del mes y el año', () => {
      component.selectedMonth = 9;
      component.selectedYear  = 2026;
      expect(component.monthLabel).toBe('Septiembre 2026');
    });

    it('isPastMonth es false cuando es el mes actual', () => {
      const now = new Date();
      component.selectedMonth = now.getMonth() + 1;
      component.selectedYear  = now.getFullYear();
      expect(component.isPastMonth).toBeFalse();
    });

    it('isPastMonth es true cuando el mes es anterior al actual', () => {
      component.selectedMonth = 1;
      component.selectedYear  = 2026;
      expect(component.isPastMonth).toBeTrue();
    });
  });

  describe('navigateMonth', () => {
    it('navegar -1 decrementa el mes', () => {
      component.selectedMonth = 9;
      component.selectedYear  = 2026;
      component.navigateMonth(-1);
      expect(component.selectedMonth).toBe(8);
      expect(component.selectedYear).toBe(2026);
    });

    it('navegar -1 desde enero pasa a diciembre del año anterior', () => {
      component.selectedMonth = 1;
      component.selectedYear  = 2026;
      component.navigateMonth(-1);
      expect(component.selectedMonth).toBe(12);
      expect(component.selectedYear).toBe(2025);
    });

    it('navegar +1 desde diciembre pasa a enero del año siguiente', () => {
      component.selectedMonth = 12;
      component.selectedYear  = 2025;
      component.navigateMonth(1);
      expect(component.selectedMonth).toBe(1);
      expect(component.selectedYear).toBe(2026);
    });

    it('no navega al futuro (mes siguiente al actual)', () => {
      const now = new Date();
      component.selectedMonth = now.getMonth() + 1;
      component.selectedYear  = now.getFullYear();
      component.navigateMonth(1);
      expect(component.selectedMonth).toBe(now.getMonth() + 1);
    });
  });

  describe('filteredClients', () => {
    beforeEach(() => {
      component.allClients = [
        { id: 'c1', name: 'Acme', isActive: true, primaryAddress: null, createdAt: '',
          hours: { clientId: 'c1', contracted: 10, delivered: 0,  available: 10 } },  // crit
        { id: 'c2', name: 'Beta', isActive: true, primaryAddress: null, createdAt: '',
          hours: { clientId: 'c2', contracted: 10, delivered: 8,  available: 2  } },  // ok
        { id: 'c3', name: 'Gamma', isActive: true, primaryAddress: null, createdAt: '',
          hours: { clientId: 'c3', contracted: 10, delivered: 12, available: 0  } },  // warn
      ];
    });

    it('sin filtros retorna todos los clientes ordenados por nombre ASC', () => {
      expect(component.filteredClients.map(c => c.id)).toEqual(['c1','c2','c3']);
    });

    it('filtra por zona cuando selectedZone está activo', () => {
      component.selectedZone = 'ok';
      expect(component.filteredClients.map(c => c.id)).toEqual(['c2']);
    });

    it('busca por nombre sin distinguir mayúsculas ni acentos', () => {
      component.allClients = [...component.allClients, makeClient({ id: 'c4', name: 'Clínica Los Robles' })];
      component.nameQuery = 'clinica';
      expect(component.filteredClients.map(c => c.id)).toEqual(['c4']);
    });

    it('cambiar de mes conserva búsqueda, servicio y zona', () => {
      component.nameQuery = 'be';
      component.serviceFilter = 'Soporte';
      component.selectedZone = 'ok';
      component.navigateMonth(-1);
      expect(component.nameQuery).toBe('be');
      expect(component.serviceFilter).toBe('Soporte');
      expect(component.selectedZone).toBe('ok');
    });
  });

  describe('estado de horas', () => {
    const load = async (hours: ClientSubscriptionHours[]) => {
      TestBed.resetTestingModule();
      return buildFixture(
        jasmine.createSpy('getAll').and.returnValue(of([makeClient()])),
        jasmine.createSpy('getSubscriptionHours').and.returnValue(of(hours)),
      );
    };
    const h = (contracted: number, delivered: number): ClientSubscriptionHours =>
      ({ clientId: 'c1', contracted, delivered, available: Math.max(0, contracted - delivered) });
    const row = (f: ComponentFixture<ClientsListComponent>) =>
      (f.nativeElement as HTMLElement).querySelector('.client-row') as HTMLElement;

    it('compara contra lo esperado al día del mes', () => {
      expect(component.getHoursState(h(20, 2))).toBe('low');
      expect(component.getHoursState(h(20, 8))).toBe('ok');
      expect(component.getHoursState(h(20, 0))).toBe('crit');
    });

    it('badge, usadas, barra y % comparten el color', async () => {
      const el = row(await load([h(20, 2)]));
      for (const cls of ['zone-badge--low', 'metric__value--low', 'bar-fill--low', 'bar-pct--low']) {
        expect(el.querySelector('.' + cls)).withContext(cls).not.toBeNull();
      }
    });

    it('mantiene el formato Contratadas / Usadas / Disponibles con %', async () => {
      const el = row(await load([h(20, 8)]));
      expect(Array.from(el.querySelectorAll('.metric__label')).map(l => l.textContent?.trim()))
        .toEqual(['Contratadas', 'Usadas', 'Disponibles']);
      expect(el.querySelector('.bar-pct')?.textContent?.trim()).toBe('40%');
    });

    it('sin contrato en el mes actual dice "Sin abono de horas"', async () => {
      expect(row(await load([])).textContent).toContain('Sin abono de horas');
    });

    it('mes cerrado sin snapshot dice "Sin datos de horas"', async () => {
      const f = await load([]);
      f.componentInstance.navigateMonth(-1);
      f.detectChanges();
      expect(row(f).textContent).toContain('Sin datos de horas');
    });

    it('Odoo caído se avisa y no se confunde con "sin abono"; otro mes que responde lo limpia', async () => {
      TestBed.resetTestingModule();
      const hoursSpy = jasmine.createSpy('getSubscriptionHours').and.returnValue(throwError(() => new Error('503')));
      const f = await buildFixture(jasmine.createSpy('getAll').and.returnValue(of([makeClient()])), hoursSpy);
      const el = f.nativeElement as HTMLElement;
      expect(row(f).textContent).toContain('Odoo no responde');
      expect(row(f).textContent).not.toContain('Sin abono');
      expect(Array.from(el.querySelectorAll('.kpi-zone__val')).map(v => v.textContent?.trim())).toEqual(['—', '—', '—', '—']);
      expect(el.querySelector('.kpi-hours')?.textContent).toContain('Odoo no responde');
      expect(el.querySelector('.kpi-hours__metrics')).toBeNull();

      hoursSpy.and.returnValue(of([h(20, 20)]));
      f.componentInstance.navigateMonth(-1);
      f.detectChanges();
      expect(el.textContent).not.toContain('Odoo no responde');
      expect(row(f).querySelector('.zone-badge--ok')).not.toBeNull();
    });
  });

  describe('columna Atención', () => {
    const task = (o: Partial<Task>): Task => ({ id: 't', clientId: 'c1', type: 'UPS_CONTROL', status: 'PENDING', ...o } as Task);
    const cell = () => {
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('.attention-cell')?.textContent?.replace(/\s+/g, ' ').trim();
    };
    beforeEach(() => { component.allClients = [makeClient()]; });
    const reload = () => component.navigateMonth(-1);

    it('muestra críticos y pendientes', () => {
      getTasksSpy.and.returnValue(of([task({}), task({ id: 't2', status: 'IN_PROGRESS' })]));
      reload();
      monitoring$.next(monitoringState({ items: [{ clientId: 'c1', severity: 'CRIT', detail: { kind: 'BACKUP' } } as MonitoringItem] }));
      expect(cell()).toBe('1 crít.2 pend.');
    });

    it('sin nada pendiente dice "Al día"', () => expect(cell()).toBe('Al día'));

    it('si fallan las tareas no dice "Al día" y los críticos se siguen viendo', () => {
      getTasksSpy.and.returnValue(throwError(() => new Error('500')));
      reload();
      expect(cell()).toBe('—');
      monitoring$.next(monitoringState({ items: [{ clientId: 'c1', severity: 'CRIT', detail: { kind: 'BACKUP' } } as MonitoringItem] }));
      expect(cell()).toBe('1 crít.');
    });

    it('con una fuente de Monitoreo cargando o caída no dice "Al día"', () => {
      monitoring$.next(monitoringState({ sourceErrors: { NETWORK: 'x' } }));
      expect(cell()).toBe('—');
      monitoring$.next(monitoringState({ loading: { BACKUP: true, NETWORK: false, EXPIRATION: false, PRTG: false } }));
      expect(cell()).toBe('—');
      monitoring$.next(monitoringState({ prtgFailingSince: '2026-12-15T10:00:00Z' }));
      expect(cell()).toBe('—');
    });

    it('cambiar de mes pide las tareas de ese mes; Monitoreo se abre una sola vez', () => {
      reload();
      expect(getTasksSpy.calls.mostRecent().args[0]).toEqual({ year: 2026, month: 11 });
      expect(storeOpenSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('drawer', () => {
    const host = () => fixture.nativeElement as HTMLElement;
    const rows = () => Array.from(host().querySelectorAll<HTMLElement>('.client-row'));
    const drawer = () => fixture.debugElement.query(By.directive(ClientDrawerStubComponent))?.componentInstance as ClientDrawerStubComponent | undefined;
    const press = (key: string, target: EventTarget = document.body) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    };
    const open = (i: number) => { rows()[i].click(); fixture.detectChanges(); };

    beforeEach(() => {
      component.allClients = [
        makeClient({ id: 'b', name: 'Beta' }), makeClient({ id: 'a', name: 'Acme' }), makeClient({ id: 'g', name: 'Gamma' }),
      ];
      fixture.detectChanges();
    });

    it('click abre, y en la misma fila cierra', () => {
      open(0);
      expect(drawer()?.client.name).toBe('Acme');
      open(0);
      expect(drawer()).toBeUndefined();
    });

    it('se cierra con drawerClosed y con Esc', () => {
      open(0);
      drawer()?.drawerClosed.emit();
      fixture.detectChanges();
      expect(drawer()).toBeUndefined();
      open(0);
      press('Escape');
      expect(drawer()).toBeUndefined();
    });

    it('↓ y ↑ recorren el orden visible y se detienen en los extremos', () => {
      open(0);
      press('ArrowUp');
      expect(drawer()?.client.name).toBe('Acme');
      press('ArrowDown');
      expect(drawer()?.client.name).toBe('Beta');
      press('ArrowDown');
      press('ArrowDown');
      expect(drawer()?.client.name).toBe('Gamma');
    });

    it('ignora las teclas mientras se escribe o hay un select abierto', () => {
      open(0);
      const input = host().querySelector('input') as HTMLInputElement;
      press('ArrowDown', input);
      press('Escape', input);
      const combo = host().querySelector('[role="combobox"]') as HTMLElement;
      press('Escape', combo);
      expect(drawer()?.client.name).toBe('Acme');
    });

    it('ignora teclas que ya atendió otro control o que vienen de un menú o diálogo', () => {
      open(0);
      const handled = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
      handled.preventDefault();
      document.body.dispatchEvent(handled);
      for (const role of ['menu', 'dialog']) {
        const overlay = document.createElement('div');
        overlay.setAttribute('role', role);
        document.body.appendChild(overlay);
        press('ArrowDown', overlay);
        press('Escape', overlay);
        overlay.remove();
      }
      expect(component.selectedId).toBe('a');
    });

    it('con el foco en una fila, las flechas lo mueven a la fila nueva', () => {
      rows()[0].focus();
      open(0);
      press('ArrowDown', rows()[0]);
      expect(document.activeElement).toBe(rows()[1]);
    });

    it('con el foco fuera de las filas, las flechas no lo roban', () => {
      open(0);
      (document.activeElement as HTMLElement | null)?.blur();
      press('ArrowDown');
      expect(component.selectedId).toBe('b');
      expect(rows()).not.toContain(document.activeElement as HTMLElement);
    });

    it('Backups sin leer para un cliente o PRTG sin primera lectura: no se afirma "al día"', () => {
      getTasksSpy.and.returnValue(of([]));
      component.navigateMonth(-1);
      open(0);
      monitoring$.next(monitoringState({ backupFailedClientIds: ['a'] }));
      fixture.detectChanges();
      expect(component.attention('a').complete).toBeFalse();
      expect(component.attention('b').complete).toBeTrue();
      expect(drawer()?.alertsFailed).toBeTrue();
      monitoring$.next(monitoringState({ prtgPending: true }));
      fixture.detectChanges();
      expect(component.attention('b').complete).toBeFalse();
      expect(drawer()?.alertsReady).toBeFalse();
      expect(drawer()?.alertsFailed).toBeFalse();
    });

    it('se cierra si la búsqueda o el filtro excluyen al cliente', () => {
      open(0);
      component.onSearch('gam');
      fixture.detectChanges();
      expect(drawer()).toBeUndefined();
      component.onSearch('');
      fixture.detectChanges();
      expect(drawer()).toBeUndefined();
    });

    it('cambiar de mes lo mantiene abierto con el período nuevo', () => {
      open(0);
      component.navigateMonth(-1);
      fixture.detectChanges();
      expect(drawer()?.client.name).toBe('Acme');
      expect(drawer()?.period).toEqual({ year: 2026, month: 11 });
    });

    it('recibe solo las alertas activas y las tareas del cliente', () => {
      getTasksSpy.and.returnValue(of([{ id: '1', clientId: 'a' }, { id: '2', clientId: 'b' }] as Task[]));
      component.navigateMonth(-1);
      monitoring$.next(monitoringState({ items: [
        { id: 'x', clientId: 'a', severity: 'WARN', source: 'BACKUP', detail: { kind: 'BACKUP' } },
        { id: 'y', clientId: 'a', severity: 'CRIT', source: 'BACKUP', detail: { kind: 'BACKUP' } },
        { id: 'z', clientId: 'a', severity: 'OK', source: 'BACKUP', detail: { kind: 'BACKUP' } },
        { id: 'w', clientId: 'b', severity: 'CRIT', source: 'BACKUP', detail: { kind: 'BACKUP' } },
      ] as MonitoringItem[] }));
      open(0);
      expect(drawer()?.alerts.map(a => a.id)).toEqual(['y', 'x']);
      expect((drawer()?.tasks as Task[]).map(t => t.id)).toEqual(['1']);
    });

    it('el panel ocupa lugar solo abierto: se desliza y la tabla se ajusta, sin taparla', () => {
      host().style.cssText = 'display:block;width:1300px;height:500px';
      const slot = host().querySelector('.drawer') as HTMLElement;
      const table = host().querySelector('.clients-table-wrap') as HTMLElement;
      expect(slot.offsetWidth).toBe(0);
      slot.style.transition = 'none';
      open(0);
      expect(slot.offsetWidth).toBe(500);
      expect(table.getBoundingClientRect().right).toBeLessThanOrEqual(slot.getBoundingClientRect().left + 1);
    });

    it('con el drawer abierto oculta Servicios y Atención', () => {
      expect(host().querySelector('.services-cell')).not.toBeNull();
      open(0);
      expect(host().querySelector('.services-cell')).toBeNull();
      expect(host().querySelector('.attention-cell')).toBeNull();
      expect(rows()[0].classList).toContain('client-row--selected');
    });
  });

  describe('getHoursPct', () => {
    it('retorna 0 cuando contracted es 0', () => {
      const h: ClientSubscriptionHours = { clientId: 'c1', contracted: 0, delivered: 0, available: 0 };
      expect(component.getHoursPct(h)).toBe(0);
    });
    it('retorna porcentaje redondeado', () => {
      const h: ClientSubscriptionHours = { clientId: 'c1', contracted: 20, delivered: 8, available: 12 };
      expect(component.getHoursPct(h)).toBe(40);
    });
    it('no cappea en 100 cuando delivered > contracted (excedente)', () => {
      const h: ClientSubscriptionHours = { clientId: 'c1', contracted: 10, delivered: 15, available: 0 };
      expect(component.getHoursPct(h)).toBe(150);
    });
  });

  describe('getHoursBarWidth', () => {
    it('devuelve el mismo valor que getHoursPct por debajo de 100', () => {
      const h: ClientSubscriptionHours = { clientId: 'c1', contracted: 20, delivered: 8, available: 12 };
      expect(component.getHoursBarWidth(h)).toBe(40);
    });
    it('cappea en 100 cuando delivered > contracted (excedente)', () => {
      const h: ClientSubscriptionHours = { clientId: 'c1', contracted: 10, delivered: 15, available: 0 };
      expect(component.getHoursBarWidth(h)).toBe(100);
    });
  });

  describe('kpiHours', () => {
    it('retorna ceros cuando no hay datos cargados', () => {
      expect(component.kpiHours).toEqual({ contracted: 0, delivered: 0, available: 0 });
    });

    it('suma horas de todos los clientes visibles con contracted > 0', () => {
      component.allClients = [
        { id: 'c1', name: 'A', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c1', contracted: 20, delivered: 8, available: 12 } },
        { id: 'c2', name: 'B', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c2', contracted: 10, delivered: 6, available: 4  } },
      ];
      expect(component.kpiHours).toEqual({ contracted: 30, delivered: 14, available: 16 });
    });

    it('excluye clientes con contracted = 0', () => {
      component.allClients = [
        { id: 'c1', name: 'A', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c1', contracted: 0, delivered: 0, available: 0 } },
        { id: 'c2', name: 'B', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c2', contracted: 10, delivered: 4, available: 6 } },
      ];
      expect(component.kpiHours).toEqual({ contracted: 10, delivered: 4, available: 6 });
    });

    it('excluye clientes sin hours cargado (skeleton)', () => {
      component.allClients = [
        { id: 'c1', name: 'A', isActive: true, primaryAddress: null, createdAt: '', hours: undefined },
        { id: 'c2', name: 'B', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c2', contracted: 10, delivered: 4, available: 6 } },
      ];
      expect(component.kpiHours).toEqual({ contracted: 10, delivered: 4, available: 6 });
    });
  });

  describe('kpiStates', () => {
    it('retorna ceros cuando no hay datos cargados', () => {
      expect(component.kpiStates).toEqual({ ok: 0, warn: 0, crit: 0, low: 0 });
    });

    it('clasifica correctamente clientes por rango de consumo', () => {
      component.allClients = [
        { id: 'c1', name: 'A', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c1', contracted: 10, delivered: 2,  available: 8  } }, // 20% low
        { id: 'c2', name: 'B', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c2', contracted: 10, delivered: 8,  available: 2  } }, // 80% ok
        { id: 'c3', name: 'C', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c3', contracted: 10, delivered: 12, available: 0  } }, // 120% warn
        { id: 'c4', name: 'D', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c4', contracted: 10, delivered: 0,  available: 10 } }, // 0% crit
      ];
      expect(component.kpiStates).toEqual({ ok: 1, warn: 1, crit: 1, low: 1 });
    });

    it('excluye clientes sin contracted (sin abono)', () => {
      component.allClients = [
        { id: 'c1', name: 'A', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c1', contracted: 0, delivered: 0, available: 0 } },
        { id: 'c2', name: 'B', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c2', contracted: 10, delivered: 9, available: 1 } },
      ];
      expect(component.kpiStates).toEqual({ ok: 1, warn: 0, crit: 0, low: 0 });
    });

    it('no se ve afectado por el filtro de zona seleccionado', () => {
      component.allClients = [
        { id: 'c1', name: 'A', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c1', contracted: 10, delivered: 2, available: 8 } }, // low
        { id: 'c2', name: 'B', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c2', contracted: 10, delivered: 8, available: 2 } }, // ok
      ];
      component.toggleZone('low');
      expect(component.kpiStates).toEqual({ ok: 1, warn: 0, crit: 0, low: 1 });
    });
  });

  describe('zonePct', () => {
    it('retorna 0 cuando no hay clientes con horas contratadas', () => {
      expect(component.zonePct(0)).toBe(0);
    });

    it('retorna el % que representa un conteo sobre el total de kpiStates', () => {
      component.allClients = [
        { id: 'c1', name: 'A', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c1', contracted: 10, delivered: 0, available: 10 } }, // 0% crit
        { id: 'c2', name: 'B', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c2', contracted: 10, delivered: 8, available: 2 } }, // ok
        { id: 'c3', name: 'C', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c3', contracted: 10, delivered: 8, available: 2 } }, // ok
        { id: 'c4', name: 'D', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c4', contracted: 10, delivered: 8, available: 2 } }, // ok
      ];
      expect(component.zonePct(component.kpiStates.ok)).toBe(75);
      expect(component.zonePct(component.kpiStates.crit)).toBe(25);
    });
  });

  describe('availableServices', () => {
    it('retorna array vacío cuando no hay clientes con servicios cargados', () => {
      component.allClients = [
        { id: 'c1', name: 'A', isActive: true, primaryAddress: null, createdAt: '' },
      ];
      expect(component.availableServices).toEqual([]);
    });

    it('retorna nombres únicos de servicios ordenados alfabéticamente', () => {
      component.allClients = [
        { id: 'c1', name: 'A', isActive: true, primaryAddress: null, createdAt: '',
          activeServices: { clientId: 'c1', services: [{ name: 'Soporte', active: true }, { name: 'Antivirus', active: true }] } },
        { id: 'c2', name: 'B', isActive: true, primaryAddress: null, createdAt: '',
          activeServices: { clientId: 'c2', services: [{ name: 'Soporte', active: true }, { name: 'Backup', active: false }] } },
      ];
      expect(component.availableServices).toEqual(['Antivirus', 'Backup', 'Soporte']);
    });
  });

  describe('serviceFilter', () => {
    beforeEach(() => {
      component.allClients = [
        { id: 'c1', name: 'Acme', isActive: true, primaryAddress: null, createdAt: '',
          activeServices: { clientId: 'c1', services: [{ name: 'Soporte', active: true }, { name: 'Antivirus', active: true }] } },
        { id: 'c2', name: 'Beta', isActive: true, primaryAddress: null, createdAt: '',
          activeServices: { clientId: 'c2', services: [{ name: 'Soporte', active: true }] } },
        { id: 'c3', name: 'Gamma', isActive: true, primaryAddress: null, createdAt: '',
          activeServices: { clientId: 'c3', services: [] } },
      ];
    });

    it('serviceFilter inicial es null (sin filtro)', () => {
      expect(component.serviceFilter).toBeNull();
    });

    it('onServiceFilterChange actualiza el filtro', () => {
      component.onServiceFilterChange('Antivirus');
      expect(component.serviceFilter).toBe('Antivirus');
    });

    it('filtra clientes que tienen el servicio seleccionado', () => {
      component.onServiceFilterChange('Antivirus');
      expect(component.filteredClients.map(c => c.id)).toEqual(['c1']);
    });

    it('incluye clientes con el servicio aunque esté inactivo', () => {
      component.allClients[1] = {
        ...component.allClients[1],
        activeServices: { clientId: 'c2', services: [{ name: 'Antivirus', active: false }] },
      };
      component.onServiceFilterChange('Antivirus');
      expect(component.filteredClients.map(c => c.id)).toContain('c2');
    });

    it('sin filtro de servicio retorna todos los clientes', () => {
      component.onServiceFilterChange(null);
      expect(component.filteredClients).toHaveSize(3);
    });
  });

  describe('toggleZone', () => {
    beforeEach(() => {
      component.allClients = [
        { id: 'c1', name: 'Acme', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c1', contracted: 10, delivered: 0,  available: 10 } }, // crit
        { id: 'c2', name: 'Beta', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c2', contracted: 10, delivered: 8,  available: 2 } }, // ok
        { id: 'c3', name: 'Gamma', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c3', contracted: 10, delivered: 12, available: 0 } }, // warn
        { id: 'c4', name: 'Delta', isActive: true, primaryAddress: null, createdAt: '', hours: { clientId: 'c4', contracted: 10, delivered: 2,  available: 8 } }, // low
      ];
    });

    it('activa una zona y filtra la tabla a esa zona', () => {
      component.toggleZone('crit');
      expect(component.selectedZone).toBe('crit');
      expect(component.filteredClients.map((c) => c.id)).toEqual(['c1']);
    });

    it('filtra la tabla a la zona low (menos de lo esperado)', () => {
      component.toggleZone('low');
      expect(component.selectedZone).toBe('low');
      expect(component.filteredClients.map((c) => c.id)).toEqual(['c4']);
    });

    it('clickear la misma zona activa la desactiva (single-select)', () => {
      component.toggleZone('ok');
      component.toggleZone('ok');
      expect(component.selectedZone).toBeNull();
      expect(component.filteredClients).toHaveSize(4);
    });

    it('clickear otra zona reemplaza la selección anterior', () => {
      component.toggleZone('crit');
      component.toggleZone('warn');
      expect(component.selectedZone).toBe('warn');
      expect(component.filteredClients.map((c) => c.id)).toEqual(['c3']);
    });

  });
});
