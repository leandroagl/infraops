import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { of, Subject, throwError } from 'rxjs';
import { ClientTicket, ClientTickets } from '../../../core/models/client.models';
import { MonitoringItem } from '../../../core/models/monitoring.models';
import { Task } from '../../../core/models/task.models';
import { ClientsService } from '../../../core/services/clients.service';
import { OdooUrlService } from '../../../core/services/odoo-url.service';
import { SharedModule } from '../../../shared/shared.module';
import { ClientDrawerComponent } from './client-drawer.component';

const currentMonth = new Intl.DateTimeFormat('es-AR', { month: 'long' }).format(new Date());
const client = (id = 'c1', name = 'ACME') => ({ id, name, primaryAddress: null, isActive: true, createdAt: '' });
const ticket = (o: Partial<ClientTicket> = {}): ClientTicket => ({
  id: 1, name: 'No imprime', assignee: 'Valen', stage: 'In Progress', team: null,
  createdAt: '2026-12-20T10:00:00.000Z', closedAt: null, slaOverdue: false, hoursSpent: 0, ...o,
});
const tickets = (o: Partial<ClientTickets> = {}): ClientTickets => ({ linked: true, open: [], closed: [], closedTotal: 0, ...o });
const closedList = (n: number) => Array.from({ length: n }, (_, i) =>
  ticket({ id: 100 + i, closedAt: '2026-12-22T10:00:00.000Z', hoursSpent: 1.5 }));
const task = (o: Partial<Task>): Task => ({ id: 't1', clientId: 'c1', type: 'UPS_CONTROL', status: 'PENDING', ...o } as Task);

describe('ClientDrawerComponent', () => {
  let fixture: ComponentFixture<ClientDrawerComponent>;
  let getOdooTickets: jasmine.Spy;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent?.replace(/\s+/g, ' ') ?? '';
  const all = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));

  const render = (inputs: Record<string, unknown> = {}) => {
    const values: Record<string, unknown> = {
      client: client(), zone: 'ok', tasks: [], tasksError: false, alerts: [], alertsReady: true,
      period: { year: 2026, month: 12 }, ...inputs,
    };
    for (const [k, v] of Object.entries(values)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    getOdooTickets = jasmine.createSpy('getOdooTickets').and.returnValue(of(tickets()));
    await TestBed.configureTestingModule({
      declarations: [ClientDrawerComponent],
      imports: [NoopAnimationsModule, RouterTestingModule, MatButtonModule, MatProgressSpinnerModule, SharedModule],
      providers: [
        { provide: ClientsService, useValue: { getOdooTickets } },
        { provide: OdooUrlService, useValue: { ticketUrl: (id: number) => `https://odoo/${id}` } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ClientDrawerComponent);
  });

  it('muestra las secciones en orden', () => {
    render();
    expect(all('.sec-label').map(s => s.querySelector('.sec-title')?.textContent?.trim())).toEqual([
      'Tickets abiertos', `Cerrados en ${currentMonth}`, 'Alertas activas', 'Mantenimientos de diciembre',
    ]);
  });

  it('los cerrados son siempre del mes en curso, aunque la lista esté en otro mes', () => {
    render({ period: { year: 2025, month: 3 } });
    expect(text()).toContain(`Cerrados en ${currentMonth}`);
    expect(text()).toContain(`Ninguno en ${currentMonth}`);
    expect(text()).toContain('Mantenimientos de marzo');
  });

  it('con más contenido que alto disponible las secciones no se recortan: scrollea el cuerpo', () => {
    getOdooTickets.and.returnValue(of(tickets({ open: Array.from({ length: 20 }, (_, i) => ticket({ id: i + 1 })) })));
    el().style.height = '400px';
    render({ tasks: Array.from({ length: 7 }, (_, i) => task({ id: `t${i}` })) });
    for (const box of all('.box')) expect(box.scrollHeight).toBeLessThanOrEqual(box.clientHeight + 1);
    const body = el().querySelector('.d-body') as HTMLElement;
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
  });

  it('ticket abierto: etapa o SLA vencido, sin asignar, equipo y link a Odoo', () => {
    getOdooTickets.and.returnValue(of(tickets({ open: [
      ticket({ id: 7, slaOverdue: true }), ticket({ id: 8, assignee: null, team: 'Laboratorio' }),
    ] })));
    render();
    const rows = all('.ticket');
    expect(rows[0].textContent).toContain('SLA vencido');
    expect(rows[0].textContent).not.toContain('In Progress');
    expect(rows[1].textContent).toContain('In Progress');
    expect(rows[1].textContent).toContain('Sin asignar');
    expect(rows[1].textContent).toContain('Laboratorio');
    expect(rows[0].getAttribute('href')).toBe('https://odoo/7');
    expect(rows[0].getAttribute('target')).toBe('_blank');
    expect(rows[0].getAttribute('rel')).toBe('noopener');
  });

  it('cerrados: muestra 4 y despliega el resto', () => {
    getOdooTickets.and.returnValue(of(tickets({ closed: closedList(6), closedTotal: 6 })));
    render();
    expect(all('.ticket')).toHaveSize(4);
    expect(all('.ticket')[0].textContent).toContain('1:30 h');
    const more = all('.more')[0];
    expect(more.textContent?.trim()).toBe('Ver los 6');
    more.click();
    fixture.detectChanges();
    expect(all('.ticket')).toHaveSize(6);
  });

  it('avisa si hay más cerrados que los recibidos', () => {
    getOdooTickets.and.returnValue(of(tickets({ closed: closedList(100), closedTotal: 130 })));
    render();
    expect(text()).toContain('Se muestran 100 de 130.');
  });

  it('al cambiar de cliente ignora la respuesta tardía del anterior y vuelve a contraer', () => {
    const first = new Subject<ClientTickets>();
    const second = new Subject<ClientTickets>();
    getOdooTickets.and.callFake((id: string) => (id === 'c1' ? first : second));
    render();
    fixture.componentInstance.showAllClosed = true;
    render({ client: client('c2', 'Beta') });
    second.next(tickets({ open: [ticket({ name: 'De Beta' })] }));
    first.next(tickets({ open: [ticket({ name: 'De ACME' })] }));
    fixture.detectChanges();
    expect(text()).toContain('De Beta');
    expect(text()).not.toContain('De ACME');
    expect(fixture.componentInstance.showAllClosed).toBeFalse();
  });

  it('no vuelve a pedir tickets si el cliente es el mismo', () => {
    render();
    render({ client: { ...client() }, period: { year: 2026, month: 11 } });
    expect(getOdooTickets).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Mantenimientos de noviembre');
  });

  it('Odoo caído: avisa, permite reintentar y el resto sigue visible', () => {
    getOdooTickets.and.returnValue(throwError(() => new Error('503')));
    render({ tasks: [task({})] });
    expect(text()).toContain('Odoo no responde, no se pudieron leer los tickets.');
    expect(text()).not.toContain('Sin tickets abiertos');
    expect(all('.maint')).toHaveSize(1);
    getOdooTickets.and.returnValue(of(tickets({ open: [ticket()] })));
    all('.retry')[0].click();
    fixture.detectChanges();
    expect(text()).toContain('No imprime');
    expect(text()).not.toContain('Odoo no responde');
  });

  it('cliente sin vincular a Odoo no se muestra como "sin tickets"', () => {
    getOdooTickets.and.returnValue(of(tickets({ linked: false })));
    render();
    expect(text()).toContain('Cliente sin vincular a Odoo');
    expect(text()).not.toContain('Sin tickets abiertos');
  });

  it('alertas: enlaza a Monitoreo filtrado; sin lectura completa no dice "sin alertas"', () => {
    render({ alertsReady: false });
    expect(text()).toContain('Leyendo Monitoreo…');
    expect(text()).not.toContain('Sin alertas en Monitoreo');
    render({ alertsReady: false, alertsFailed: true });
    expect(text()).toContain('Alguna fuente de Monitoreo no respondió');
    render({ alertsReady: true, alertsFailed: false });
    expect(text()).toContain('Sin alertas en Monitoreo');
    render({ alerts: [{ id: 'a', severity: 'CRIT', title: 'Backup fallido', subtitle: 'Job diario', clientId: 'c1' } as MonitoringItem] });
    expect(all('.alert')[0].getAttribute('href')).toBe('/monitoreo?client=c1');
    expect(all('.alert')[0].textContent).toContain('Backup fallido');
  });

  it('mantenimientos: hechos/total y link al mes elegido; error y carga no se confunden con vacío', () => {
    render({ tasks: [task({ status: 'DONE' }), task({ id: 't2' }), task({ id: 't3', type: 'EXPIRATION_CONTROL' })] });
    expect(all('.sec-label')[3].textContent).toContain('1/2');
    expect(all('.maint')).toHaveSize(2);
    expect(all('.maint')[0].getAttribute('href')).toBe('/tasks?client=c1&year=2026&month=12');
    render({ tasks: [task({ technician: { id: 'x', user: { id: 'u', name: 'Enzo', email: '', avatarUrl: null } } })] });
    expect(all('.maint')[0].textContent).toContain('Enzo');
    render({ tasks: null, tasksError: true });
    expect(text()).toContain('No se pudieron cargar los mantenimientos.');
    render({ tasks: null, tasksError: false });
    expect(text()).not.toContain('Sin mantenimientos');
    render({ tasks: [] });
    expect(text()).toContain('Sin mantenimientos en el ciclo');
  });

  it('emite drawerClosed al cerrar', () => {
    render();
    const spy = jasmine.createSpy('closed');
    fixture.componentInstance.drawerClosed.subscribe(spy);
    el().querySelector<HTMLElement>('[data-testid="close"]')?.click();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
