import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { of, throwError } from 'rxjs';
import { MaintenancePlanningComponent, PLANNING_PREFS_KEY } from './maintenance-planning.component';
import { SchedulesService } from '../../../core/services/schedules.service';
import { ClientSchedule, MonthlyPreview } from '../../../core/models/schedule.models';
import { ToastService } from '../../../shared/components/toast/toast.service';

const now = new Date();
const YEAR = now.getFullYear();

function sched(clientId: string, name: string, over: Partial<ClientSchedule> = {}): ClientSchedule {
  return {
    id: `s-${clientId}`, clientId, client: { id: clientId, name },
    scheduleGroup: 'BIMONTHLY_EVEN', technicianId: 't-1', technician: null, isActive: true,
    ...over,
  };
}

function preview(month: number, over: Partial<MonthlyPreview> = {}): MonthlyPreview {
  return {
    year: YEAR, month, group: month % 2 === 0 ? 'BIMONTHLY_EVEN' : 'BIMONTHLY_ODD',
    clients: [], clientsWithoutTechnician: 0, wasGenerated: true,
    taskStats: { total: 10, done: 8, notDone: 2, clientsWithTasks: 5 }, taskTypesWithoutTags: [],
    ...over,
  };
}

describe('MaintenancePlanningComponent', () => {
  let fixture: ComponentFixture<MaintenancePlanningComponent>;

  /** Las filas que salen (`@listItem` / `@expandCollapse` :leave) se quitan del DOM al terminar la animación. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  let comp: MaintenancePlanningComponent;
  let svc: jasmine.SpyObj<SchedulesService>;
  let toast: jasmine.SpyObj<ToastService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  const el = (): HTMLElement => fixture.nativeElement;

  beforeEach(async () => {
    localStorage.removeItem(PLANNING_PREFS_KEY);
    svc = jasmine.createSpyObj('SchedulesService', [
      'findAll', 'getClients', 'getTechnicians', 'getRotationConfig', 'getMonthlyPreview', 'upsert',
    ]);
    svc.findAll.and.returnValue(of([
      sched('c1', 'ACME'),
      sched('c2', 'Atalaya', { scheduleGroup: 'BIMONTHLY_ODD', technicianId: null }),
    ]));
    svc.getClients.and.returnValue(of([
      { id: 'c1', name: 'ACME', isActive: true },
      { id: 'c2', name: 'Atalaya', isActive: true },
      { id: 'c3', name: 'Cliente Nuevo', isActive: true },
      { id: 'c4', name: 'Dado de baja', isActive: false },
    ]));
    svc.getTechnicians.and.returnValue(of([
      { id: 't-1', user: { name: 'Enzo', avatarUrl: null } },
      { id: 't-2', user: { name: 'Valen', avatarUrl: null } },
    ]));
    svc.getRotationConfig.and.returnValue(of({ id: 'r', isActive: true, frequency: 'EVERY_GENERATION', generationsSinceLastRotation: 0 }));
    svc.getMonthlyPreview.and.callFake((_y: number, m: number) => of(preview(m)));
    toast = jasmine.createSpyObj('ToastService', ['ok', 'error']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      declarations: [MaintenancePlanningComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatButtonToggleModule, MatSelectModule, MatFormFieldModule,
        MatInputModule, MatButtonModule, MatIconModule, MatProgressBarModule,
      ],
      providers: [
        { provide: SchedulesService, useValue: svc },
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: dialog },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(MaintenancePlanningComponent);
    comp = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('asignaciones', () => {
    it('una fila por cliente activo; los que no tienen schedule quedan sin grupo', () => {
      expect(comp.rows.map(r => r.clientId).sort()).toEqual(['c1', 'c2', 'c3']);
      expect(comp.rows.find(r => r.clientId === 'c3')!.scheduleGroup).toBeNull();
    });

    it('agrupa en Sin grupo (primero), Grupo A y Grupo B', () => {
      expect(comp.groups.map(g => g.key)).toEqual(['NONE', 'BIMONTHLY_EVEN', 'BIMONTHLY_ODD']);
      expect(comp.groups.map(g => g.rows.length)).toEqual([1, 1, 1]);
      expect(el().querySelectorAll('.dr-group').length).toBe(3);
      expect(el().querySelectorAll('.mp-row').length).toBe(3);
      expect(el().querySelector('mat-table')).toBeNull();
    });

    it('oculta el grupo Sin grupo cuando está vacío', () => {
      comp.rows = comp.rows.filter(r => r.clientId !== 'c3');
      expect(comp.groups.map(g => g.key)).toEqual(['BIMONTHLY_EVEN', 'BIMONTHLY_ODD']);
    });

    it('resume clientes, grupos, sin grupo y sin técnico', () => {
      expect(comp.summary).toEqual({ total: 3, groupA: 1, groupB: 1, noGroup: 1, noTechnician: 1 });
    });

    it('busca por nombre de cliente sin acentos', () => {
      comp.search = 'atalaya';
      expect(comp.groups.flatMap(g => g.rows).map(r => r.clientId)).toEqual(['c2']);
    });

    it('filtra por técnico', () => {
      comp.technicianFilter = 't-1';
      expect(comp.groups.flatMap(g => g.rows).map(r => r.clientId)).toEqual(['c1']);
    });

    it('meses activos: marca los del grupo', () => {
      expect(comp.monthMarks('BIMONTHLY_EVEN').filter(m => m.active).length).toBe(6);
      expect(comp.monthMarks('BIMONTHLY_EVEN')[1].active).toBe(true);
      expect(comp.monthMarks('BIMONTHLY_ODD')[0].active).toBe(true);
      expect(comp.monthMarks(null).some(m => m.active)).toBe(false);
    });

    // Referencias nuevas en cada change detection recrean todas las filas del *ngFor → loop que cuelga el navegador.
    it('groups/summary/monthMarks devuelven la misma referencia si nada cambió', () => {
      expect(comp.groups).toBe(comp.groups);
      expect(comp.summary).toBe(comp.summary);
      expect(comp.monthMarks('BIMONTHLY_EVEN')).toBe(comp.monthMarks('BIMONTHLY_EVEN'));
    });

    it('groups se recalcula al cambiar filas, búsqueda o filtro de técnico', () => {
      const before = comp.groups;
      comp.search = 'atalaya';
      expect(comp.groups).not.toBe(before);
      const afterSearch = comp.groups;
      comp.technicianFilter = 't-1';
      expect(comp.groups).not.toBe(afterSearch);
      const afterTech = comp.groups;
      comp.rows = [...comp.rows];
      expect(comp.groups).not.toBe(afterTech);
    });

    it('cambiar grupo: guarda, actualiza la fila en el lugar y la mueve de card', () => {
      const saved = sched('c3', 'Cliente Nuevo', { scheduleGroup: 'BIMONTHLY_ODD', technicianId: null });
      svc.upsert.and.returnValue(of(saved));
      const row = comp.rows.find(r => r.clientId === 'c3')!;

      comp.onGroupChange(row, 'BIMONTHLY_ODD');

      expect(svc.upsert).toHaveBeenCalledWith('c3', { scheduleGroup: 'BIMONTHLY_ODD', technicianId: null });
      expect(comp.groups.find(g => g.key === 'BIMONTHLY_ODD')!.rows.map(r => r.clientId)).toContain('c3');
      expect(comp.saved).toBe(true);
      expect(svc.findAll).toHaveBeenCalledTimes(1);
    });

    it('cambiar técnico: guarda con el grupo actual', () => {
      svc.upsert.and.returnValue(of(sched('c2', 'Atalaya', { scheduleGroup: 'BIMONTHLY_ODD', technicianId: 't-2' })));
      const row = comp.rows.find(r => r.clientId === 'c2')!;
      comp.onTechnicianChange(row, 't-2');
      expect(svc.upsert).toHaveBeenCalledWith('c2', { scheduleGroup: 'BIMONTHLY_ODD', technicianId: 't-2' });
      expect(comp.rows.find(r => r.clientId === 'c2')!.technicianId).toBe('t-2');
    });

    it('si falla el guardado, revierte y avisa', () => {
      svc.upsert.and.returnValue(throwError(() => ({ error: { message: 'nope' } })));
      const row = comp.rows.find(r => r.clientId === 'c1')!;
      comp.onTechnicianChange(row, 't-2');
      expect(comp.rows.find(r => r.clientId === 'c1')!.technicianId).toBe('t-1');
      expect(toast.error).toHaveBeenCalledWith('nope');
    });
  });

  describe('orden por nombre y cards colapsables', () => {
    const names = () => Array.from(el().querySelectorAll('.adm-name')).map(n => n.textContent?.trim());

    beforeEach(async () => {
      comp.rows = comp.rows.map(r => ({ ...r, scheduleGroup: 'BIMONTHLY_EVEN' as const }));
      fixture.detectChanges();
      await settle();
    });
    afterEach(() => localStorage.removeItem(PLANNING_PREFS_KEY));

    it('ordena A→Z por defecto y pasa a Z→A recordándolo', async () => {
      expect(names()).toEqual(['ACME', 'Atalaya', 'Cliente Nuevo']);
      comp.onSortChange('desc');
      fixture.detectChanges();
      await settle();
      expect(names()).toEqual(['Cliente Nuevo', 'Atalaya', 'ACME']);
      expect(JSON.parse(localStorage.getItem(PLANNING_PREFS_KEY)!).sortDir).toBe('desc');
    });

    it('click en el header colapsa la card y lo recuerda', async () => {
      (el().querySelector('.dr-group-hd') as HTMLElement).click();
      fixture.detectChanges();
      await settle();
      expect(el().querySelectorAll('.mp-row').length).toBe(0);
      expect(JSON.parse(localStorage.getItem(PLANNING_PREFS_KEY)!).collapsed).toEqual(['BIMONTHLY_EVEN']);
    });

    it('con búsqueda o filtro de técnico activo la card se muestra abierta', async () => {
      comp.toggleGroup(comp.groups[0]);
      comp.search = 'acme';
      fixture.detectChanges();
      await settle();
      expect(el().querySelectorAll('.mp-row').length).toBe(1);

      comp.search = '';
      comp.technicianFilter = 't-1';
      fixture.detectChanges();
      await settle();
      expect(names()).toEqual(['ACME']);
    });
  });

  describe('tira de 12 meses', () => {
    it('un mes por card con grupo y estado', () => {
      expect(comp.months.length).toBe(12);
      expect(comp.months[0].group).toBe('BIMONTHLY_ODD');
      expect(comp.months[1].group).toBe('BIMONTHLY_EVEN');
      expect(comp.months[now.getMonth()].isCurrent).toBe(true);
      expect(el().querySelectorAll('.mp-month').length).toBe(12);
    });

    it('cambiar de año recarga los 12 meses', () => {
      svc.getMonthlyPreview.calls.reset();
      comp.prevYear();
      expect(comp.year).toBe(YEAR - 1);
      expect(svc.getMonthlyPreview).toHaveBeenCalledTimes(12);
      expect(svc.getMonthlyPreview).toHaveBeenCalledWith(YEAR - 1, 1);
    });

    it('al generar el ciclo, refresca solo el mes en curso', () => {
      svc.getMonthlyPreview.calls.reset();
      svc.getMonthlyPreview.and.returnValue(of(preview(now.getMonth() + 1, { taskStats: { total: 99, done: 0, notDone: 0, clientsWithTasks: 9 } })));
      comp.onGenerated();
      expect(svc.getMonthlyPreview).toHaveBeenCalledTimes(1);
      expect(comp.months[now.getMonth()].preview!.taskStats!.total).toBe(99);
    });
  });

  describe('rotación', () => {
    it('abre el popup con dlg-md y actualiza la config al guardar', () => {
      const cfg = { id: 'r', isActive: false, frequency: 'EVERY_GENERATION' as const, generationsSinceLastRotation: 0 };
      dialog.open.and.returnValue({ afterClosed: () => of(cfg) } as ReturnType<MatDialog['open']>);
      comp.openRotation();
      expect(dialog.open).toHaveBeenCalledWith(jasmine.any(Function), jasmine.objectContaining({ panelClass: 'dlg-md', maxWidth: '92vw' }));
      expect(comp.rotation!.isActive).toBe(false);
    });
  });
});
