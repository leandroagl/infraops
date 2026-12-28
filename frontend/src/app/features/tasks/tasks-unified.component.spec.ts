import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { TaskCreateDialogComponent } from './task-create-dialog/task-create-dialog.component';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialogModule, MatDialog } from '@angular/material/dialog';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { TasksUnifiedComponent, TASKS_FILTERS_KEY } from './tasks-unified.component';
import { TasksService } from '../../core/services/tasks.service';
import { AuthService } from '../../core/services/auth.service';
import { ClientsService } from '../../core/services/clients.service';
import { TechniciansService } from '../../core/services/technicians.service';
import { Task } from '../../core/models/task.models';
import { environment } from '../../../environments/environment';
import { MaintenanceDeviationsService } from '../../core/services/maintenance-deviations.service';
import { MaintenanceDeviationDto } from '../../core/models/maintenance-deviation.models';
import { ToastService } from '../../shared/components/toast/toast.service';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';

function makeTask(id: string, clientId: string, clientName: string, status: Task['status'] = 'PENDING'): Task {
  return {
    id, clientId, technicianId: 'tech-1',
    type: 'SERVER_HOST_MAINTENANCE', status,
    scheduledDate: '2026-08-01', completedDate: null,
    odooTicketId: null, expirationType: null, createdAt: '2026-08-01T00:00:00Z',
    client: { id: clientId, name: clientName },
    technician: { id: 'tech-1', user: { id: 'u1', name: 'Valen', email: 'v@ondra', avatarUrl: null } },
  };
}

function makeDeviation(taskId: string, overrides: Partial<MaintenanceDeviationDto> = {}): MaintenanceDeviationDto {
  return {
    id: 'dev-1', logId: 'log-1', taskId, ruleId: 'rule-1',
    taskType: 'QNAP_MAINTENANCE', signalKey: 'maxUsedSpacePct', operator: 'gt',
    thresholdNumber: 90, thresholdBoolean: null, detectedValueNumber: 95, detectedValueBoolean: null,
    helpdeskTeamId: 7, tagIds: [], status: 'PENDING',
    detectedAt: '2026-08-01T00:00:00Z', resolvedAt: null, resolvedByUserId: null, odooTicketId: null,
    ...overrides,
  };
}

describe('TasksUnifiedComponent', () => {
  let queryParams: Record<string, string>;
  let component: TasksUnifiedComponent;
  let fixture: ComponentFixture<TasksUnifiedComponent>;
  let tasksServiceSpy: jasmine.SpyObj<TasksService>;
  let authServiceSpy: jasmine.SpyObj<AuthService>;
  let clientsServiceSpy: jasmine.SpyObj<ClientsService>;
  let techniciansServiceSpy: jasmine.SpyObj<TechniciansService>;
  let maintenanceDeviationsServiceSpy: jasmine.SpyObj<MaintenanceDeviationsService>;
  const now = new Date();

  beforeEach(async () => {
    localStorage.removeItem(TASKS_FILTERS_KEY);
    queryParams = {};
    tasksServiceSpy      = jasmine.createSpyObj('TasksService', ['getAll']);
    authServiceSpy       = jasmine.createSpyObj('AuthService', ['getCurrentUser']);
    clientsServiceSpy    = jasmine.createSpyObj('ClientsService', ['getAll']);
    techniciansServiceSpy = jasmine.createSpyObj('TechniciansService', ['getAll']);
    maintenanceDeviationsServiceSpy = jasmine.createSpyObj('MaintenanceDeviationsService', ['getByTaskIds']);
    maintenanceDeviationsServiceSpy.getByTaskIds.and.returnValue(of([]));

    tasksServiceSpy.getAll.and.returnValue(of([
      makeTask('t1', 'c1', 'ACME S.A.', 'DONE'),
      makeTask('t2', 'c1', 'ACME S.A.', 'PENDING'),
      makeTask('t3', 'c2', 'Distribuidora', 'IN_PROGRESS'),
    ]));
    clientsServiceSpy.getAll.and.returnValue(of([]));
    techniciansServiceSpy.getAll.and.returnValue(of([]));
    authServiceSpy.getCurrentUser.and.returnValue({
      id: 'u1', name: 'Omar Admin', email: 'omar@ondra', role: 'ADMIN', technicianId: null, avatarUrl: null,
    });

    await TestBed.configureTestingModule({
      declarations: [TasksUnifiedComponent],
      imports: [NoopAnimationsModule, ReactiveFormsModule, MatButtonModule, MatIconModule, MatDialogModule, MatSnackBarModule],
      providers: [
        { provide: TasksService,       useValue: tasksServiceSpy       },
        { provide: AuthService,        useValue: authServiceSpy        },
        { provide: ClientsService,     useValue: clientsServiceSpy     },
        { provide: TechniciansService, useValue: techniciansServiceSpy },
        { provide: MaintenanceDeviationsService, useValue: maintenanceDeviationsServiceSpy },
        { provide: MatDialog,      useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: ToastService,   useValue: jasmine.createSpyObj('ToastService', ['ok', 'error']) },
        { provide: ActivatedRoute, useValue: { snapshot: { get queryParamMap() { return convertToParamMap(queryParams); } } } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(TasksUnifiedComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('carga las tareas del mes y año actuales al iniciar', () => {
    expect(tasksServiceSpy.getAll).toHaveBeenCalledWith(
      jasmine.objectContaining({ month: now.getMonth() + 1, year: now.getFullYear() })
    );
  });

  it('carga la lista de clientes al iniciar', () => {
    expect(clientsServiceSpy.getAll).toHaveBeenCalled();
  });

  it('carga la lista de técnicos al iniciar', () => {
    expect(techniciansServiceSpy.getAll).toHaveBeenCalled();
  });

  it('agrupa las tareas por cliente', () => {
    expect(component.groups.length).toBe(2);
    expect(component.groups[0].clientId).toBe('c1');
    expect(component.groups[0].tasks.length).toBe(2);
    expect(component.groups[1].clientId).toBe('c2');
  });

  it('calcula stats correctamente', () => {
    expect(component.stats.assigned).toBe(3);
    expect(component.stats.done).toBe(1);
    expect(component.stats.pending).toBe(1);
    expect(component.stats.inprogress).toBe(1);
  });

  it('onTechnicianAssigned actualiza el técnico de la tarea en el array local sin recargar', () => {
    const updated = { ...makeTask('t2', 'c1', 'ACME S.A.', 'PENDING'), technicianId: 'tech-2' };

    component.onTechnicianAssigned(updated);

    const task = component.tasks.find(t => t.id === 't2');
    expect(task?.technicianId).toBe('tech-2');
    expect(tasksServiceSpy.getAll).toHaveBeenCalledTimes(1);
  });

  it('stats excluye tareas EXPIRATION_CONTROL de los conteos del ciclo', () => {
    tasksServiceSpy.getAll.and.returnValue(of([
      makeTask('t1', 'c1', 'ACME S.A.', 'DONE'),
      makeTask('t2', 'c1', 'ACME S.A.', 'PENDING'),
      { ...makeTask('t3', 'c2', 'Distribuidora', 'PENDING'), type: 'EXPIRATION_CONTROL', technicianId: null, technician: undefined },
    ]));
    component.load();

    expect(component.stats.assigned).toBe(2);
    expect(component.stats.done).toBe(1);
    expect(component.stats.pending).toBe(1);
  });

  it('navegar al mes anterior recarga con el mes correcto', () => {
    const prevMonth = component.currentMonth === 1 ? 12 : component.currentMonth - 1;
    const prevYear  = component.currentMonth === 1 ? component.currentYear - 1 : component.currentYear;
    component.prevMonth();
    expect(tasksServiceSpy.getAll).toHaveBeenCalledWith(
      jasmine.objectContaining({ month: prevMonth, year: prevYear })
    );
  });

  it('TECHNICIAN ve todas las tareas por defecto (sin filtro de técnico automático)', () => {
    authServiceSpy.getCurrentUser.and.returnValue({
      id: 'u2', name: 'Valentina', email: 'valen@ondra', role: 'TECHNICIAN', technicianId: 'tech-1', avatarUrl: null,
    });
    tasksServiceSpy.getAll.and.returnValue(of([]));
    component.ngOnInit();
    const lastCall = tasksServiceSpy.getAll.calls.mostRecent().args[0] as Record<string, unknown>;
    expect(lastCall['technicianId']).toBeUndefined();
  });

  it('onFilterChange pasa techFilter (technicianId) a la API', () => {
    component.techFilter = 'tech-1';
    component.onFilterChange();
    expect(tasksServiceSpy.getAll).toHaveBeenCalledWith(
      jasmine.objectContaining({ technicianId: 'tech-1' })
    );
  });

  it('onFilterChange pasa clientFilter a la API', () => {
    component.clientFilter = 'c1';
    component.onFilterChange();
    expect(tasksServiceSpy.getAll).toHaveBeenCalledWith(
      jasmine.objectContaining({ clientId: 'c1' })
    );
  });

  it('onFilterChange pasa typeFilter a la API', () => {
    component.typeFilter = 'VEEAM_BACKUP';
    component.onFilterChange();
    expect(tasksServiceSpy.getAll).toHaveBeenCalledWith(
      jasmine.objectContaining({ type: 'VEEAM_BACKUP' })
    );
  });

  it('onFilterChange pasa statusFilter a la API', () => {
    component.statusFilter = 'DONE';
    component.onFilterChange();
    expect(tasksServiceSpy.getAll).toHaveBeenCalledWith(
      jasmine.objectContaining({ status: 'DONE' })
    );
  });

  it('onStatusFilterChange setea statusFilter y recarga', () => {
    component.onStatusFilterChange('PENDING');
    expect(component.statusFilter).toBe('PENDING');
    expect(tasksServiceSpy.getAll).toHaveBeenCalledWith(
      jasmine.objectContaining({ status: 'PENDING' })
    );
  });

  it('onStatusFilterChange("DOC_INCOMPLETE") filtra por docIncomplete sin status', () => {
    component.onStatusFilterChange('DOC_INCOMPLETE');
    expect(component.statusFilter).toBeNull();
    expect(component.docIncompleteFilter).toBe(true);
    const last = tasksServiceSpy.getAll.calls.mostRecent().args[0]!;
    expect(last.docIncomplete).toBe(true);
    expect(last.status).toBeUndefined();
  });

  it('elegir otro estado apaga el filtro de doc incompleta', () => {
    component.onStatusFilterChange('DOC_INCOMPLETE');
    component.onStatusFilterChange('DONE');
    expect(component.docIncompleteFilter).toBe(false);
    expect(tasksServiceSpy.getAll.calls.mostRecent().args[0]!.docIncomplete).toBeUndefined();
  });

  it('cycleStatusOptions suma la opción Doc incompleta', () => {
    expect(component.cycleStatusOptions.at(-1)).toEqual({ value: 'DOC_INCOMPLETE', label: 'Doc incompleta' });
  });

  it('onStatusFilterChange con null limpia statusFilter', () => {
    component.statusFilter = 'DONE';
    component.onStatusFilterChange(null);
    expect(component.statusFilter).toBeNull();
  });

  it('clearFilters resetea todos los filtros y recarga', () => {
    component.clientFilter = 'c1';
    component.typeFilter   = 'AV_CONTROL';
    component.statusFilter = 'PENDING';
    component.techFilter   = 'tech-1';
    component.clearFilters();
    expect(component.clientFilter).toBeNull();
    expect(component.typeFilter).toBeNull();
    expect(component.statusFilter).toBeNull();
    expect(component.techFilter).toBeNull();
    expect(tasksServiceSpy.getAll).toHaveBeenCalled();
  });

  describe('filtros persistentes', () => {
    afterEach(() => localStorage.removeItem(TASKS_FILTERS_KEY));

    function recreate(): void {
      fixture = TestBed.createComponent(TasksUnifiedComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    }

    it('al cambiar filtros los guarda y al volver a la vista los restaura y los aplica en la carga', () => {
      component.onClientFilterChange('c1');
      component.onTypeFilterChange('VEEAM_BACKUP');
      component.onTechFilterChange('tech-1');
      component.onStatusFilterChange('DOC_INCOMPLETE');

      tasksServiceSpy.getAll.calls.reset();
      recreate();

      expect(component.clientFilter).toBe('c1');
      expect(component.typeFilter).toBe('VEEAM_BACKUP');
      expect(component.techFilter).toBe('tech-1');
      expect(component.docIncompleteFilter).toBe(true);
      expect(tasksServiceSpy.getAll).toHaveBeenCalledWith(jasmine.objectContaining({
        clientId: 'c1', type: 'VEEAM_BACKUP', technicianId: 'tech-1', docIncomplete: true,
      }));
    });

    it('restaura el filtro Sin asignar', () => {
      component.onUnassignedFilterChange(true);
      recreate();
      expect(component.unassignedFilter).toBe(true);
    });

    it('clearFilters también limpia lo guardado', () => {
      component.onClientFilterChange('c1');
      component.clearFilters();
      recreate();
      expect(component.clientFilter).toBeNull();
    });

    it('ignora un valor guardado inválido', () => {
      localStorage.setItem(TASKS_FILTERS_KEY, '{no json');
      recreate();
      expect(component.hasActiveFilters).toBe(false);
    });

    it('?client=&year=&month= abre filtrado por ese cliente y mes, sin aplicar ni pisar los filtros guardados', () => {
      const stored = JSON.stringify({ statusFilter: 'DONE', clientFilter: 'c9' });
      localStorage.setItem(TASKS_FILTERS_KEY, stored);
      queryParams = { client: 'c1', year: '2026', month: '11' };
      tasksServiceSpy.getAll.calls.reset();
      recreate();
      expect(tasksServiceSpy.getAll.calls.mostRecent().args[0]).toEqual({ clientId: 'c1', year: 2026, month: 11 });
      expect(localStorage.getItem(TASKS_FILTERS_KEY)).toBe(stored);
      component.onStatusFilterChange('PENDING');
      component.prevMonth();
      expect(localStorage.getItem(TASKS_FILTERS_KEY)).withContext('tampoco al cambiar algo en esa visita').toBe(stored);
    });

    it('un período inválido en la URL usa el mes actual', () => {
      const now = new Date();
      for (const month of ['13', 'x']) {
        queryParams = { client: 'c1', year: '2026', month };
        recreate();
        expect(component.currentMonth).toBe(now.getMonth() + 1);
        expect(component.currentYear).toBe(now.getFullYear());
      }
    });
  });

  it('hasActiveFilters es true cuando hay algún filtro activo', () => {
    component.clientFilter = 'c1';
    expect(component.hasActiveFilters).toBeTrue();
  });

  it('hasActiveFilters es false cuando no hay filtros activos', () => {
    component.clientFilter = null;
    component.typeFilter   = null;
    component.statusFilter = null;
    component.techFilter   = null;
    expect(component.hasActiveFilters).toBeFalse();
  });

  it('cycleClosed es true cuando el mes seleccionado es anterior al actual', () => {
    component.currentYear  = now.getFullYear();
    component.currentMonth = now.getMonth() === 0 ? 12 : now.getMonth();
    if (component.currentMonth === 12) component.currentYear = now.getFullYear() - 1;
    expect(component.cycleClosed).toBeTrue();
  });

  it('cycleClosed es false para el mes actual', () => {
    component.currentMonth = now.getMonth() + 1;
    component.currentYear  = now.getFullYear();
    expect(component.cycleClosed).toBeFalse();
  });

  it('muestra error si la carga falla', () => {
    tasksServiceSpy.getAll.and.returnValue(throwError(() => new Error('red')));
    component.load();
    expect(component.error).toBeTruthy();
  });

  describe('canCreateTask', () => {
    it('es true para ADMIN cuando allowManualTaskCreation está habilitado', () => {
      environment.allowManualTaskCreation = true;
      authServiceSpy.getCurrentUser.and.returnValue({ id: 'u1', name: 'Admin User', email: 'a@ondra', role: 'ADMIN', technicianId: null, avatarUrl: null });
      expect(component.canCreateTask).toBeTrue();
      environment.allowManualTaskCreation = false;
    });

    it('es false para ADMIN cuando allowManualTaskCreation está deshabilitado', () => {
      environment.allowManualTaskCreation = false;
      authServiceSpy.getCurrentUser.and.returnValue({ id: 'u1', name: 'Admin User', email: 'a@ondra', role: 'ADMIN', technicianId: null, avatarUrl: null });
      expect(component.canCreateTask).toBeFalse();
    });

    it('es false para TL aunque allowManualTaskCreation esté habilitado', () => {
      environment.allowManualTaskCreation = true;
      authServiceSpy.getCurrentUser.and.returnValue({ id: 'u3', name: 'TL User', email: 'tl@ondra', role: 'TL', technicianId: 'tl-1', avatarUrl: null });
      expect(component.canCreateTask).toBeFalse();
      environment.allowManualTaskCreation = false;
    });

    it('es false para COORDINATOR aunque allowManualTaskCreation esté habilitado', () => {
      environment.allowManualTaskCreation = true;
      authServiceSpy.getCurrentUser.and.returnValue({ id: 'u4', name: 'Coordinator User', email: 'lau@ondra', role: 'COORDINATOR', technicianId: null, avatarUrl: null });
      expect(component.canCreateTask).toBeFalse();
      environment.allowManualTaskCreation = false;
    });
  });

  it('botón Nueva tarea no se muestra cuando allowManualTaskCreation es false', () => {
    environment.allowManualTaskCreation = false;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button[color="primary"]')).toBeNull();
  });

  it('abre el popup Nueva tarea en tamaño chico (dlg-sm)', () => {
    const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as any);
    component.openCreateDialog();
    expect(dialog.open).toHaveBeenCalledWith(TaskCreateDialogComponent, jasmine.objectContaining({
      panelClass: 'dlg-sm', maxWidth: '92vw',
    }));
  });

  describe('deviationBadges', () => {
    it('pide los desvíos de todas las tareas cargadas', () => {
      expect(maintenanceDeviationsServiceSpy.getByTaskIds).toHaveBeenCalledWith(['t1', 't2', 't3']);
    });

    it('calcula un badge por tarea a partir de las detecciones devueltas', () => {
      maintenanceDeviationsServiceSpy.getByTaskIds.and.returnValue(of([
        makeDeviation('t1', { status: 'PENDING' }),
        makeDeviation('t2', { status: 'CONFIRMED', odooTicketId: 55 }),
      ]));
      component.load();

      expect(component.deviationBadges['t1']?.status).toBe('PENDING');
      expect(component.deviationBadges['t2']).toEqual({ status: 'CONFIRMED', count: 1, ticketIds: [55] });
      expect(component.deviationBadges['t3']).toBeNull();
    });

    it('deja deviationBadges en {} si falla la carga', () => {
      maintenanceDeviationsServiceSpy.getByTaskIds.and.returnValue(throwError(() => new Error('fail')));
      component.load();
      expect(component.deviationBadges).toEqual({});
    });

    it('onTaskDeviationsChanged actualiza el badge de la tarea seleccionada sin recargar', () => {
      component.selectedTask = { ...component.tasks[0] };
      component.deviationBadges = { t1: null };

      component.onTaskDeviationsChanged([makeDeviation('t1', { status: 'PENDING' })]);

      expect(component.deviationBadges['t1']?.status).toBe('PENDING');
      expect(tasksServiceSpy.getAll).toHaveBeenCalledTimes(1);
    });

    it('onTaskDeviationsChanged no hace nada si no hay tarea seleccionada', () => {
      component.selectedTask = null;
      component.deviationBadges = { t1: null };

      component.onTaskDeviationsChanged([makeDeviation('t1', { status: 'PENDING' })]);

      expect(component.deviationBadges).toEqual({ t1: null });
    });

    it('no llama al service si no hay tareas cargadas', () => {
      tasksServiceSpy.getAll.and.returnValue(of([]));
      maintenanceDeviationsServiceSpy.getByTaskIds.calls.reset();
      component.load();
      expect(maintenanceDeviationsServiceSpy.getByTaskIds).not.toHaveBeenCalled();
      expect(component.deviationBadges).toEqual({});
    });
  });

  describe('generación del ciclo (banner)', () => {
    const asRole = (role: 'ADMIN' | 'TL' | 'TECHNICIAN' | 'COORDINATOR'): void => {
      authServiceSpy.getCurrentUser.and.returnValue({
        id: 'u9', name: 'X', email: 'x@ondra', role, technicianId: null, avatarUrl: null,
      });
      fixture.detectChanges();
    };
    const banner = (): HTMLElement | null => fixture.nativeElement.querySelector('app-cycle-generation');

    it('ADMIN ve el banner en el mes en curso, con links a Admin', () => {
      asRole('ADMIN');
      expect(component.canGenerateCycle).toBe(true);
      expect(banner()).not.toBeNull();
      expect(banner()!.getAttribute('variant')).toBe('banner');
    });

    it('TL ve el banner (genera sin entrar a Admin)', () => {
      asRole('TL');
      expect(component.canGenerateCycle).toBe(true);
      expect(banner()).not.toBeNull();
    });

    it('TECHNICIAN y COORDINATOR no lo ven', () => {
      asRole('TECHNICIAN');
      expect(banner()).toBeNull();
      asRole('COORDINATOR');
      expect(banner()).toBeNull();
    });

    it('en un mes anterior no se muestra', () => {
      component.prevMonth();
      fixture.detectChanges();
      expect(banner()).toBeNull();
    });

    it('al generar recarga el ciclo (las tareas nuevas las crea el backend)', () => {
      tasksServiceSpy.getAll.calls.reset();
      component.onCycleGenerated();
      expect(tasksServiceSpy.getAll).toHaveBeenCalledTimes(1);
    });
  });

  it('el engranaje lleva a Admin → Mantenimientos → Tipos de tarea', () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate');
    component.openTasksConfig();
    expect(router.navigate).toHaveBeenCalledWith(['/admin/mantenimientos'], { queryParams: { tab: 'tipos' } });
  });
});
