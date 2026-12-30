import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterModule, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { SheetDoc, TeamSheet, TeamSheetSummary, TeamTechnician } from '../../../core/models/team.models';
import { TeamService } from '../../../core/services/team.service';
import { SharedModule } from '../../../shared/shared.module';
import { TeamSheetComponent } from './team-sheet.component';

const ana: TeamTechnician = { id: 'ana', name: 'Ana', avatarUrl: null };
const beto: TeamTechnician = { id: 'beto', name: 'Beto', avatarUrl: null };

const doc = (over: Partial<SheetDoc> = {}): SheetDoc => ({
  taskId: 't1', clientId: 'c1', clientName: 'Agro del Litoral', type: 'UPS_CONTROL', expirationType: null,
  start: 5, pending: 3, completed: 2, reason: null,
  docCheck: [{ assetId: 1, name: 'UPS-01', missing: ['mac', 'ip', 'serial'], warnings: [], checkedAt: 'x' }],
  ...over,
});

const sheet = (summary: Partial<TeamSheetSummary> = {}, over: Partial<TeamSheet> = {}): TeamSheet => ({
  technician: ana, year: 2027, month: 3,
  summary: {
    docControls: 8, had: 0, documented: 0, notDocumented: 0, pendingItems: 0, unknownStart: 0, unverified: 0,
    total: 14, closed: 14, notDone: 0, open: 0, unchecked: 0, deviationTickets: 0, ...summary,
  },
  notDocumented: [], documented: [], unchecked: [], notDone: [], ...over,
});

describe('TeamSheetComponent', () => {
  let fixture: ComponentFixture<TeamSheetComponent>;
  let component: TeamSheetComponent;
  let team: jasmine.SpyObj<TeamService>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (sel: string) => Array.from(el().querySelectorAll(sel)).map(e => e.textContent!.replace(/\s+/g, ' ').trim());
  const click = (sel: string) => { el().querySelector<HTMLElement>(sel)!.click(); fixture.detectChanges(); };
  /** Pregunta → respuesta completa (con sus aclaraciones). */
  const answers = () => Object.fromEntries(Array.from(el().querySelectorAll('.qa')).map(row => [
    row.querySelector('dt')!.textContent!.trim(), row.querySelector('dd')!.textContent!.replace(/\s+/g, ' ').trim(),
  ]));

  function open(data: TeamSheet | Observable<TeamSheet> = sheet(), today = new Date(2027, 2, 10)): void {
    jasmine.clock().install();
    jasmine.clock().mockDate(today);
    team.sheet.and.returnValue(data instanceof Observable ? data : of(data));
    fixture = TestBed.createComponent(TeamSheetComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    team = jasmine.createSpyObj('TeamService', ['technicians', 'sheet']);
    team.technicians.and.returnValue(of([ana, beto]));
    await TestBed.configureTestingModule({
      declarations: [TeamSheetComponent],
      imports: [NoopAnimationsModule, MatButtonModule, MatProgressBarModule, RouterModule, SharedModule],
      providers: [provideRouter([]), { provide: TeamService, useValue: team }],
    }).compileComponents();
  });
  afterEach(() => jasmine.clock().uninstall());

  describe('mes', () => {
    const disabled = (label: string) => el().querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.disabled;

    it('abre en el actual y no pasa de ahí', () => {
      open();
      expect(text('.month-label')).toEqual(['Marzo 2027']);
      expect(team.technicians).toHaveBeenCalledOnceWith(2027, 3);
      expect(disabled('Mes siguiente')).toBeTrue();
      expect(disabled('Mes anterior')).toBeFalse();
    });

    it('no va antes de enero de 2027', () => {
      open(sheet(), new Date(2027, 1, 1));
      click('[aria-label="Mes anterior"]');
      expect(text('.month-label')).toEqual(['Enero 2027']);
      expect(disabled('Mes anterior')).toBeTrue();
    });

    it('antes de enero de 2027 muestra enero, sin poder moverse', () => {
      open(sheet(), new Date(2026, 11, 29));
      expect(text('.month-label')).toEqual(['Enero 2027']);
      expect(disabled('Mes anterior')).toBeTrue();
      expect(disabled('Mes siguiente')).toBeTrue();
    });

    it('cruza de año', () => {
      open(sheet(), new Date(2028, 0, 5));
      click('[aria-label="Mes anterior"]');
      expect(team.technicians.calls.mostRecent().args).toEqual([2027, 12]);
    });
  });

  describe('técnico', () => {
    it('arranca en el primero y cambia al elegir otro', () => {
      open();
      expect(text('.pick')[0]).toContain('Ana');
      expect(team.sheet).toHaveBeenCalledOnceWith('ana', 2027, 3);
      click('.pick:nth-child(2)');
      expect(team.sheet.calls.mostRecent().args).toEqual(['beto', 2027, 3]);
      expect(el().querySelector('.pick[aria-current="true"]')!.textContent).toContain('Beto');
    });

    it('al cambiar de mes lo conserva si sigue; si no, toma el primero', () => {
      open();
      click('.pick:nth-child(2)');
      click('[aria-label="Mes anterior"]');
      expect(team.sheet.calls.mostRecent().args).toEqual(['beto', 2027, 2]);
      team.technicians.and.returnValue(of([ana]));
      click('[aria-label="Mes anterior"]');
      expect(team.sheet.calls.mostRecent().args).toEqual(['ana', 2027, 1]);
    });

    it('una respuesta vieja no pisa a la nueva', () => {
      const old = new Subject<TeamSheet>();
      open(old);
      team.sheet.and.returnValue(of(sheet({ closed: 3, total: 3 })));
      click('.pick:nth-child(2)');
      old.next(sheet({ closed: 9, total: 9 }));
      fixture.detectChanges();
      expect(answers()['¿Cerró sus tareas?']).toBe('3 de 3');
    });
  });

  describe('resumen', () => {
    it('con pendientes', () => {
      open(sheet({ had: 5, documented: 3, notDocumented: 2, pendingItems: 5, closed: 12, notDone: 1, open: 1, unchecked: 1 }));
      expect(answers()).toEqual({
        '¿Había para documentar?': 'Sí, en 5 de 8 controles',
        '¿Se documentó?': 'En 3 sí, en 2 no 5 datos pendientes',
        '¿Cerró sus tareas?': '12 de 14 1 no realizada · 1 sin cerrar',
        '¿Quedó algo sin controlar?': '1 equipo',
      });
    });

    it('todo en orden', () => {
      open(sheet({ had: 5, documented: 5 }));
      expect(answers()).toEqual({
        '¿Había para documentar?': 'Sí, en 5 de 8 controles', '¿Se documentó?': 'Sí, todo',
        '¿Cerró sus tareas?': '14 de 14', '¿Quedó algo sin controlar?': 'No',
      });
    });

    it('nada documentado → No', () => {
      open(sheet({ had: 1, notDocumented: 1, pendingItems: 1 }));
      expect(answers()['¿Se documentó?']).toBe('No 1 dato pendiente');
    });

    it('no había: no pregunta si se documentó', () => {
      open();
      expect(answers()['¿Había para documentar?']).toBe('No');
      expect(answers()['¿Se documentó?']).toBeUndefined();
    });

    it('aclara lo que no se sabe, sin afirmar que no había', () => {
      open(sheet({ docControls: 2, unknownStart: 2, unverified: 1 }));
      expect(answers()['¿Había para documentar?']).toBe('Sin dato 2 controles sin dato de inicio · 1 sin verificar');
    });

    it('sin controles con ficha', () => {
      open(sheet({ docControls: 0 }));
      expect(answers()['¿Había para documentar?']).toBe('Sin controles con ficha');
    });

    it('contexto: solo tickets por hallazgos', () => {
      open(sheet({ deviationTickets: 4 }));
      expect(text('.ctx')).toEqual(['4 Tickets abiertos por hallazgos']);
    });
  });

  describe('evidencia', () => {
    const full = () => sheet({}, {
      notDocumented: [doc(), doc({ taskId: 't2', clientId: 'c2', clientName: 'Bodega', completed: null, start: null, reason: 'Sin factura' })],
      unchecked: [{ taskId: 't3', clientId: 'c1', clientName: 'Agro', type: 'WINDOWS_DOMAIN_MAINTENANCE', expirationType: null, equipment: 'DC-02', reason: 'Sin RDP' }],
      notDone: [{ taskId: 't4', clientId: 'c1', clientName: 'Agro', type: 'EXPIRATION_CONTROL', expirationType: 'domain', reason: null }],
      documented: [doc({ taskId: 't5', clientName: 'Óptica', pending: 0, completed: 1, docCheck: null })],
    });

    it('secciones en orden, con "se documentó" cerrada', () => {
      open(full());
      expect(text('.sec')).toEqual([
        'Había y no se documentó (2)', 'No se pudo controlar (1)', 'Tareas no realizadas (1)', 'Había y se documentó (1)',
      ]);
      expect(Array.from(el().querySelectorAll('.sec')).map(s => s.getAttribute('aria-expanded'))).toEqual(['true', 'true', 'true', 'false']);
      expect(el().textContent).not.toContain('Óptica');
      el().querySelectorAll<HTMLElement>('.sec')[3].click();
      fixture.detectChanges();
      expect(text('.done-row')).toEqual(['Óptica · UPS 1 dato completado']);
    });

    it('las secciones vacías no se muestran', () => {
      open();
      expect(text('.sec')).toEqual([]);
    });

    it('la card muestra detalle, avance y motivo', () => {
      open(full());
      const cards = () => text('app-card-shell');
      expect(cards()[0]).toContain('3 datos · Sin motivo cargado');
      expect(cards()[1]).not.toContain('Sin motivo cargado');
      el().querySelectorAll<HTMLElement>('.cs-toggle').forEach(b => b.click());
      fixture.detectChanges();
      expect(cards()[0]).toContain('UPS-01 MAC, IP, Serie');
      expect(cards()[0]).toContain('Completó 2 de 5 datos');
      expect(cards()[1]).toContain('Por qué: Sin factura');
      expect(cards()[1]).not.toContain('Completó');
      expect(cards()[2]).toContain('DC-02');
      expect(cards()[2]).toContain('Por qué: Sin RDP');
      expect(cards()[3]).toContain('Dominio');
      expect(cards()[3]).toContain('Sin motivo cargado');
    });

    it('"Ver tarea" abre las tareas del cliente en ese mes', () => {
      open(full());
      click('.cs-toggle');
      const link = el().querySelector<HTMLAnchorElement>('app-card-shell a')!;
      expect(link.textContent!.trim()).toBe('Ver tarea');
      expect(link.getAttribute('href')).toBe('/tasks?client=c1&year=2027&month=3');
    });
  });

  describe('estados', () => {
    it('cargando', () => {
      open(new Subject<TeamSheet>());
      expect(el().querySelector('mat-progress-bar')).toBeTruthy();
      expect(el().querySelector('.qa')).toBeNull();
    });

    it('mes sin tareas', () => {
      team.technicians.and.returnValue(of([]));
      open();
      expect(el().textContent).toContain('No hay tareas asignadas en marzo 2027');
      expect(team.sheet).not.toHaveBeenCalled();
    });

    it('error con reintento', () => {
      open(throwError(() => new Error('500')));
      expect(el().textContent).toContain('No se pudo cargar la ficha');
      expect(el().querySelector('mat-progress-bar')).toBeNull();
      team.sheet.and.returnValue(of(sheet()));
      click('.retry');
      expect(el().textContent).not.toContain('No se pudo cargar la ficha');
      expect(answers()['¿Cerró sus tareas?']).toBe('14 de 14');
    });

    it('error al traer los técnicos', () => {
      team.technicians.and.returnValue(throwError(() => new Error('500')));
      open();
      expect(el().textContent).toContain('No se pudo cargar la ficha');
      expect(el().textContent).not.toContain('No hay tareas');
    });
  });
});
