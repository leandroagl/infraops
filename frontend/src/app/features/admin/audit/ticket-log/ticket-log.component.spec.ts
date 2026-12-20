import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { of, throwError } from 'rxjs';

import { TicketLogComponent } from './ticket-log.component';
import { TicketLogService } from '../../../../core/services/ticket-log.service';
import { ClientsService } from '../../../../core/services/clients.service';
import { OdooUrlService } from '../../../../core/services/odoo-url.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { TicketLogListResult } from '../../../../core/models/ticket-log.models';

const listResult: TicketLogListResult = {
  items: [
    {
      id: 't1', createdAt: new Date().toISOString(), odooTicketId: 4530, source: 'BACKUP', trigger: 'AUTO',
      userId: null, userName: null, clientId: 'c1', clientName: 'Acme', title: 'Job con error', sourceRef: 'BACKUP:c1:x',
    },
    {
      id: 't2', createdAt: new Date().toISOString(), odooTicketId: 4531, source: 'TASK', trigger: 'MANUAL',
      userId: 'u1', userName: 'Valen', clientId: 'c1', clientName: 'Acme', title: null, sourceRef: 'task-1',
    },
  ],
  total: 120,
  summary: {
    total: 38, manual: 9, auto: 29, unknown: 0,
    bySource: { TASK: 6, CYCLE: 0, DEVIATION: 5, BACKUP: 14, NETWORK: 8, EXPIRATION: 5, PRTG: 0 },
  },
};

describe('TicketLogComponent', () => {
  let fixture: ComponentFixture<TicketLogComponent>;
  let component: TicketLogComponent;
  let tickets: jasmine.SpyObj<TicketLogService>;
  let toast: jasmine.SpyObj<ToastService>;

  const el = (sel: string): HTMLElement | null => fixture.nativeElement.querySelector(sel);
  const all = (sel: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(sel));
  const lastFilters = () => tickets.list.calls.mostRecent().args[0];

  beforeEach(async () => {
    tickets = jasmine.createSpyObj('TicketLogService', ['list', 'openers', 'exportCsv']);
    toast = jasmine.createSpyObj('ToastService', ['ok', 'error', 'info', 'warn']);
    tickets.list.and.returnValue(of(listResult));
    tickets.openers.and.returnValue(of([{ id: 'u1', name: 'Valen' }]));

    await TestBed.configureTestingModule({
      declarations: [TicketLogComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatButtonModule, MatNativeDateModule, MatDatepickerModule,
        MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatSelectModule, MatTooltipModule,
      ],
      providers: [
        { provide: TicketLogService, useValue: tickets },
        { provide: ClientsService, useValue: { getAll: () => of([{ id: 'c1', name: 'Acme' }]) } },
        { provide: OdooUrlService, useValue: { ticketUrl: (id: number) => `https://odoo/t/${id}` } },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TicketLogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('al iniciar carga la página 1 del mes actual (del 1 a hoy) y los usuarios del filtro', () => {
    const now = new Date();
    const pad = (n: number): string => String(n).padStart(2, '0');
    const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
    expect(tickets.list).toHaveBeenCalledWith({ from: `${ym}-01`, to: `${ym}-${pad(now.getDate())}` }, 1, 50);
    expect(tickets.openers).toHaveBeenCalled();
    expect(component.openers.length).toBe(1);
    expect(component.clients.length).toBe(1);
  });

  it('la banda resumen muestra total, automáticos, manuales y un chip por origen', () => {
    expect(el('.tl-summary')!.textContent).toContain('38');
    expect(el('.tl-summary')!.textContent).toContain('29');
    expect(all('.tl-origin').map(c => c.textContent!.replace(/\s+/g, ' ').trim()))
      .toEqual(['Tarea 6', 'Ciclo 0', 'Desvío 5', 'Backups 14', 'Red 8', 'Vencimientos 5', 'PRTG 0']);
  });

  it('click en un chip de origen filtra por ese origen desde la página 1; de nuevo lo quita', () => {
    component.page = 3;
    all('.tl-origin')[3].click();
    expect(lastFilters().source).toBe('BACKUP');
    expect(component.page).toBe(1);

    all('.tl-origin')[3].click();
    expect(lastFilters().source).toBeUndefined();
  });

  it('agrupa las filas por día y muestra ticket con link a Odoo, origen y quién lo abrió', () => {
    expect(el('.tl-day')!.textContent).toContain('Hoy');
    const rows = all('.tl-row:not(.tl-head)');
    expect(rows.length).toBe(2);
    const link = rows[0].querySelector('a.tl-ticket') as HTMLAnchorElement;
    expect(link.textContent!.trim()).toBe('#04530');
    expect(link.href).toBe('https://odoo/t/4530');
    expect(link.target).toBe('_blank');
    expect(rows[0].textContent).toContain('Backups');
    expect(rows[0].textContent).toContain('Automático');
    expect(rows[1].textContent).toContain('Valen');
  });

  it('la lista tiene cabecera de columnas', () => {
    expect(all('.tl-head > span').map(e => e.textContent!.trim()))
      .toEqual(['Hora', 'Ticket', 'Origen', 'Cliente', 'Abierto por']);
  });

  it('sin tickets no muestra la cabecera', () => {
    tickets.list.and.returnValue(of({ ...listResult, items: [], total: 0 }));
    component.load();
    fixture.detectChanges();
    expect(el('.tl-head')).toBeNull();
  });

  it('cambiar un filtro vuelve a la página 1 con el filtro', () => {
    component.page = 2;
    component.filters.trigger = 'MANUAL';
    component.applyFilters();
    expect(component.page).toBe(1);
    expect(lastFilters().trigger).toBe('MANUAL');
  });

  it('limpiar filtros vuelve al mes actual sin otros filtros', () => {
    component.filters = { source: 'TASK', clientId: 'c1' };
    component.clearFilters();
    expect(lastFilters().source).toBeUndefined();
    expect(lastFilters().clientId).toBeUndefined();
    expect(lastFilters().from).toMatch(/-01$/);
  });

  it('paginado: siguiente pide la página 2', () => {
    expect(component.canPrev).toBeFalse();
    component.nextPage();
    expect(tickets.list.calls.mostRecent().args[1]).toBe(2);
  });

  it('exportar descarga el CSV con los filtros', () => {
    tickets.exportCsv.and.returnValue(of(new Blob(['fecha'])));
    spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
    spyOn(URL, 'revokeObjectURL');
    const click = jasmine.createSpy('click');
    const realCreate = document.createElement.bind(document);
    spyOn(document, 'createElement').and.callFake((tag: string) =>
      tag === 'a' ? ({ click, href: '', download: '' } as unknown as HTMLElement) : realCreate(tag),
    );

    component.exportCsv();

    expect(tickets.exportCsv).toHaveBeenCalledWith(jasmine.objectContaining({ from: jasmine.any(String) }));
    expect(click).toHaveBeenCalled();
  });

  it('error al cargar muestra toast con el mensaje del backend', () => {
    tickets.list.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
    component.load();
    expect(toast.error).toHaveBeenCalledWith('boom');
  });

  it('sin tickets muestra el vacío', () => {
    tickets.list.and.returnValue(of({ ...listResult, items: [], total: 0 }));
    component.load();
    fixture.detectChanges();
    expect(el('.adm-empty')).not.toBeNull();
  });
});
