import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { CommonModule } from '@angular/common';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CycleTableComponent, TASKS_PREFS_KEY } from './cycle-table.component';
import { Task, TaskGroup } from '../../../core/models/task.models';
import { Technician } from '../../../core/models/technician.models';
import { Client } from '../../../core/models/client.models';
import { SharedModule } from '../../../shared/shared.module';

const makeTechnicianUser = (id: string, name: string, email: string) => ({
  id, name, email, avatarUrl: null,
  role: 'TECHNICIAN' as const, isActive: true, mustChangePassword: false, createdAt: '2026-01-01',
});

const TECHNICIANS: Technician[] = [
  { id: 'tech1', createdAt: '2026-01-01', user: makeTechnicianUser('u1', 'Valen', 'v@ondra') },
  { id: 'tech2', createdAt: '2026-01-01', user: makeTechnicianUser('u2', 'Enzo', 'e@ondra') },
];

const TASK_TYPES = [
  { value: 'SERVER_HOST_MAINTENANCE', label: 'Servidores' },
  { value: 'VEEAM_BACKUP', label: 'Veeam Backup' },
];

const TASK_STATUSES = [
  { value: 'PENDING', label: 'Pendiente' },
  { value: 'DONE', label: 'Hecho' },
];

function makeTask(id: string, clientId: string, techId: string, status: Task['status'] = 'PENDING'): Task {
  return {
    id, clientId, technicianId: techId,
    type: 'SERVER_HOST_MAINTENANCE', status,
    scheduledDate: '2026-08-01', completedDate: null,
    odooTicketId: 3810, expirationType: null, createdAt: '2026-08-01T00:00:00Z',
    client: { id: clientId, name: 'ACME S.A.' },
    technician: { id: techId, user: { id: 'u1', name: 'Valen', email: 'v@ondra', avatarUrl: null } },
  };
}

const GROUPS: TaskGroup[] = [
  {
    clientId: 'c1', clientName: 'ACME S.A.',
    tasks: [makeTask('t1', 'c1', 'tech1', 'DONE'), makeTask('t2', 'c1', 'tech1', 'PENDING')],
  },
  {
    clientId: 'c2', clientName: 'Distribuidora Norte',
    tasks: [makeTask('t3', 'c2', 'tech2', 'IN_PROGRESS')],
  },
];

describe('CycleTableComponent', () => {
  let component: CycleTableComponent;
  let fixture: ComponentFixture<CycleTableComponent>;

  beforeEach(async () => {
    localStorage.removeItem(TASKS_PREFS_KEY);
    await TestBed.configureTestingModule({
      declarations: [CycleTableComponent],
      imports: [NoopAnimationsModule, CommonModule, SharedModule, MatFormFieldModule, MatSelectModule, MatMenuModule, MatButtonModule, MatTooltipModule],
    }).compileComponents();
    fixture = TestBed.createComponent(CycleTableComponent);
    component = fixture.componentInstance;
    component.groups = GROUPS;
    component.selectedTaskId = null;
    component.taskTypes = TASK_TYPES;
    component.technicians = TECHNICIANS;
    component.taskStatuses = TASK_STATUSES;
    fixture.detectChanges();
  });

  it('no recrea las filas cuando el padre reconstruye los grupos (el tooltip de notas sobrevive al hover)', () => {
    const rowBefore = fixture.nativeElement.querySelector('.task-row');
    // El padre arma `groups` con un getter: objetos de grupo nuevos en cada change detection
    component.groups = GROUPS.map(g => ({ ...g, tasks: [...g.tasks] }));
    fixture.detectChanges();
    const rowAfter = fixture.nativeElement.querySelector('.task-row');
    expect(rowAfter).toBe(rowBefore);
  });

  it('renderiza un group-header por cada grupo', () => {
    const headers = fixture.nativeElement.querySelectorAll('.group-header');
    expect(headers.length).toBe(2);
    expect(headers[0].textContent).toContain('ACME S.A.');
    expect(headers[1].textContent).toContain('Distribuidora Norte');
  });

  it('renderiza una fila por cada tarea', () => {
    const rows = fixture.nativeElement.querySelectorAll('.task-row');
    expect(rows.length).toBe(3);
  });

  it('emite taskSelected al hacer click en una fila', () => {
    const emitted: Task[] = [];
    component.taskSelected.subscribe((t: Task) => emitted.push(t));
    const row: HTMLElement = fixture.nativeElement.querySelector('.task-row');
    row.click();
    expect(emitted.length).toBe(1);
    expect(emitted[0].id).toBe('t1');
  });

  it('aplica clase selected a la fila cuyo id coincide con selectedTaskId', () => {
    component.selectedTaskId = 't2';
    fixture.detectChanges();
    const rows: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.task-row');
    expect(rows[1].classList).toContain('selected');
    expect(rows[0].classList).not.toContain('selected');
  });

  it('muestra el progreso por grupo (done/total)', () => {
    const headers = fixture.nativeElement.querySelectorAll('.group-header');
    expect(headers[0].textContent).toContain('1/2');
  });

  it('muestra el número de ticket Odoo', () => {
    const firstRow: HTMLElement = fixture.nativeElement.querySelector('.task-row');
    expect(firstRow.textContent).toContain('3810');
  });

  describe('orden por cliente y grupos colapsables', () => {
    const clients = () => Array.from(fixture.nativeElement.querySelectorAll('.group-label__client'))
      .map(n => (n as HTMLElement).textContent?.trim());

    afterEach(() => localStorage.removeItem(TASKS_PREFS_KEY));

    it('ordena los clientes A→Z por defecto aunque el padre los pase en otro orden', () => {
      component.groups = [GROUPS[1], GROUPS[0]];
      fixture.detectChanges();
      expect(clients()).toEqual(['ACME S.A.', 'Distribuidora Norte']);
    });

    it('el toggle de orden pasa a Z→A y lo recuerda', () => {
      component.onSortChange('desc');
      fixture.detectChanges();
      expect(clients()).toEqual(['Distribuidora Norte', 'ACME S.A.']);
      expect(JSON.parse(localStorage.getItem(TASKS_PREFS_KEY)!).sortDir).toBe('desc');
    });

    it('click en el header del cliente oculta sus tareas y lo recuerda', () => {
      (fixture.nativeElement.querySelector('.group-header') as HTMLElement).click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('.task-row').length).toBe(1);
      expect(fixture.nativeElement.querySelectorAll('.group-header').length).toBe(2);
      expect(JSON.parse(localStorage.getItem(TASKS_PREFS_KEY)!).collapsed).toEqual(['c1']);
    });

    it('sortedGroups devuelve la misma referencia si nada cambió (evita recrear filas)', () => {
      expect(component.sortedGroups).toBe(component.sortedGroups);
    });
  });

  describe('typeLabel', () => {
    it('retorna el subtipo de vencimiento para EXPIRATION_CONTROL con expirationType conocido', () => {
      const t = { ...makeTask('tx', 'c1', 'tech1'), type: 'EXPIRATION_CONTROL' as const, expirationType: 'domain' };
      expect(component.typeLabel(t)).toBe('Dominio');
    });

    it('retorna "Vencimiento" para EXPIRATION_CONTROL sin expirationType', () => {
      const t = { ...makeTask('tx', 'c1', 'tech1'), type: 'EXPIRATION_CONTROL' as const, expirationType: null };
      expect(component.typeLabel(t)).toBe('Vencimiento');
    });

    it('retorna el label genérico para tipos no-expiration', () => {
      const t = makeTask('tx', 'c1', 'tech1');
      expect(component.typeLabel(t)).toBe('VMware / BMC');
    });
  });

  describe('filtros en el header de columna', () => {
    it('renderiza un mat-select de Tipo con las opciones de taskTypes', () => {
      const select: HTMLElement = fixture.nativeElement.querySelector('.col-type-filter mat-select');
      expect(select).toBeTruthy();
    });

    it('emite typeFilterChange al elegir un tipo', () => {
      const emitted: (string | null)[] = [];
      component.typeFilterChange.subscribe((v: string | null) => emitted.push(v));

      component.onTypeFilterChange('VEEAM_BACKUP');

      expect(emitted).toEqual(['VEEAM_BACKUP']);
    });

    it('renderiza un mat-select de Técnico con las opciones de technicians', () => {
      const select: HTMLElement = fixture.nativeElement.querySelector('.col-tech-filter mat-select');
      expect(select).toBeTruthy();
    });

    it('emite techFilterChange al elegir un técnico', () => {
      const emitted: (string | null)[] = [];
      component.techFilterChange.subscribe((v: string | null) => emitted.push(v));

      component.onTechFilterChange('tech2');

      expect(emitted).toEqual(['tech2']);
    });

    it('selectedTechnicianObj resuelve el técnico según techFilter', () => {
      component.techFilter = 'tech2';
      expect(component.selectedTechnicianObj?.user.name).toBe('Enzo');
    });

    it('selectedTechnicianObj es null cuando no hay techFilter', () => {
      component.techFilter = null;
      expect(component.selectedTechnicianObj).toBeNull();
    });

    it('renderiza el botón de filtro de cliente en el header de la columna Tipo', () => {
      const btn: HTMLElement = fixture.nativeElement.querySelector('.col-type-filter .client-filter-btn');
      expect(btn).toBeTruthy();
    });

    it('client-filter-btn no tiene clase active cuando clientFilter es null', () => {
      component.clientFilter = null;
      fixture.detectChanges();
      const btn: HTMLElement = fixture.nativeElement.querySelector('.client-filter-btn');
      expect(btn.classList).not.toContain('client-filter-btn--active');
    });

    it('client-filter-btn tiene clase active cuando hay clientFilter activo', () => {
      const CLIENTS: Client[] = [
        { id: 'c1', name: 'ACME S.A.', primaryAddress: null, isActive: true, createdAt: '2026-01-01' },
      ];
      component.clients = CLIENTS;
      component.clientFilter = 'c1';
      fixture.detectChanges();
      const btn: HTMLElement = fixture.nativeElement.querySelector('.client-filter-btn');
      expect(btn.classList).toContain('client-filter-btn--active');
    });

    it('emite clientFilterChange al llamar onClientFilterChange', () => {
      const emitted: (string | null)[] = [];
      component.clientFilterChange.subscribe((v: string | null) => emitted.push(v));

      component.onClientFilterChange('c1');

      expect(emitted).toEqual(['c1']);
    });

    it('emite clientFilterChange con null al llamar onClientFilterChange(null)', () => {
      const emitted: (string | null)[] = [];
      component.clientFilterChange.subscribe((v: string | null) => emitted.push(v));

      component.onClientFilterChange(null);

      expect(emitted).toEqual([null]);
    });

    it('renderiza un mat-select de Estado con las opciones de taskStatuses', () => {
      const select: HTMLElement = fixture.nativeElement.querySelector('.col-status-filter mat-select');
      expect(select).toBeTruthy();
    });

    it('emite statusFilterChange al elegir un estado', () => {
      const emitted: (string | null)[] = [];
      component.statusFilterChange.subscribe((v: string | null) => emitted.push(v));

      component.onStatusFilterChange('DONE');

      expect(emitted).toEqual(['DONE']);
    });

    it('el trigger de Técnico agrupa avatar y nombre en un contenedor con clase tech-trigger', () => {
      component.techFilter = 'tech1';
      fixture.detectChanges();
      const trigger: HTMLElement = fixture.nativeElement.querySelector('.col-tech-filter .tech-trigger');
      expect(trigger).toBeTruthy();
      expect(trigger.textContent).toContain('Valen');
    });
  });

  describe('deviationBadge', () => {
    const task = makeTask('t1', 'c1', 'tech1');

    it('devuelve null si no hay badge para esa tarea', () => {
      component.deviationBadges = {};
      expect(component.deviationBadge(task)).toBeNull();
    });

    it('devuelve el badge de la tarea si existe', () => {
      component.deviationBadges = { t1: { status: 'PENDING', count: 1, ticketIds: [] } };
      expect(component.deviationBadge(task)?.status).toBe('PENDING');
    });

    it('deviationBadgeClass es badge--warn para PENDING', () => {
      component.deviationBadges = { t1: { status: 'PENDING', count: 1, ticketIds: [] } };
      expect(component.deviationBadgeClass(task)).toBe('badge--warn');
    });

    it('deviationBadgeClass es badge--accent para CONFIRMED', () => {
      component.deviationBadges = { t1: { status: 'CONFIRMED', count: 1, ticketIds: [1] } };
      expect(component.deviationBadgeClass(task)).toBe('badge--accent');
    });

    it('deviationBadgeTooltip describe la cantidad de pendientes', () => {
      component.deviationBadges = { t1: { status: 'PENDING', count: 2, ticketIds: [] } };
      expect(component.deviationBadgeTooltip(task)).toBe('2 desvíos pendientes de confirmación');
    });

    it('deviationBadgeTooltip lista los tickets confirmados', () => {
      component.deviationBadges = { t1: { status: 'CONFIRMED', count: 2, ticketIds: [10, 20] } };
      expect(component.deviationBadgeTooltip(task)).toBe('Tickets #10, #20');
    });

    it('deviationBadgeTooltip es "" si no hay badge', () => {
      component.deviationBadges = {};
      expect(component.deviationBadgeTooltip(task)).toBe('');
    });
  });

  describe('chip doc incompleta', () => {
    const rowWith = (status: Task['status'], docGapCount: number | null) => {
      component.groups = [{ clientId: 'c1', clientName: 'ACME', tasks: [{ ...makeTask('t9', 'c1', 'tech1', status), docGapCount }] }];
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('.task-row') as HTMLElement;
    };

    it('DONE con docGapCount 3 muestra "doc incompleta · 3"', () => {
      expect(rowWith('DONE', 3).textContent).toContain('doc incompleta · 3');
    });

    it('ESCALATED con faltantes también muestra el chip', () => {
      expect(rowWith('ESCALATED', 1).textContent).toContain('doc incompleta · 1');
    });

    it('PENDING con faltantes no muestra el chip', () => {
      expect(rowWith('PENDING', 3).textContent).not.toContain('doc incompleta');
    });

    it('DONE con 0 o null no muestra el chip', () => {
      expect(rowWith('DONE', 0).textContent).not.toContain('doc incompleta');
      expect(rowWith('DONE', null).textContent).not.toContain('doc incompleta');
    });
  });
});
