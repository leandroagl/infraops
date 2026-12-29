import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SimpleChange, NO_ERRORS_SCHEMA } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { fakeAsync, tick } from '@angular/core/testing';
import { NEVER, Subject, of, throwError } from 'rxjs';

import { DrawerShellComponent } from '../../../shared/components/drawer-shell/drawer-shell.component';
import { VeeamControl } from '../../../core/models/veeam-control.models';
import { VeeamControlService } from '../../../core/services/veeam-control.service';
import { TaskDrawerComponent } from './task-drawer.component';
import { InfradocService } from '../../../core/services/infradoc.service';
import { MaintenanceLogsService } from '../../../core/services/maintenance-logs.service';
import { TasksService } from '../../../core/services/tasks.service';
import { TaskConfigService } from '../../../core/services/task-config.service';
import { NotificationsService } from '../../../core/services/notifications.service';
import { OdooUrlService } from '../../../core/services/odoo-url.service';
import { MaintenanceDeviationsService } from '../../../core/services/maintenance-deviations.service';
import { DeviationRulesService } from '../../../core/services/deviation-rules.service';
import { Task, TaskType, TaskStatus, TaskTypeConfigDto } from '../../../core/models/task.models';
import {
  TerminalPayload,
  MaintenancePayload,
  WindowsDomainPayload,
} from '../../../core/models/maintenance-log.models';
import { UserRole } from '../../../core/models/auth.models';
import { ToastService } from '../../../shared/components/toast/toast.service';

// ── Test helpers ────────────────────────────────────────────────────────────

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    clientId: 'client-1',
    technicianId: 'tech-1',
    type: 'WINDOWS_DOMAIN_MAINTENANCE',
    status: 'PENDING',
    scheduledDate: '2099-01-01',
    completedDate: null,
    odooTicketId: null,
    expirationType: null,
    createdAt: '2026-01-01T00:00:00Z',
    client: { id: 'client-1', name: 'Acme Corp' },
    ...overrides,
  };
}

function futureDate(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().split('T')[0];
}

function makeWindowsDomainPayload(overrides: Partial<WindowsDomainPayload> = {}): WindowsDomainPayload {
  return {
    type: 'WINDOWS_DOMAIN_MAINTENANCE',
    windows: { servers: [], domainControllers: [] },
    ...overrides,
  };
}

function makeTerminalPayload(overrides: Partial<TerminalPayload> = {}): TerminalPayload {
  return {
    type: 'TERMINAL_MAINTENANCE',
    checks: { cleanedTemp: true, windowsUpdates: true, antivirusOk: true, diskSpace: true, licenses: true },
    network: { connectivity: true, switches: true },
    ...overrides,
  };
}

const mockDialog = {
  open: () => ({ afterClosed: () => of(null) }),
} as unknown as MatDialog;

const mockOdooUrl = { ticketUrl: (id: number) => `https://ondra.odoo.com/odoo/helpdesk/7/tickets/${id}` } as any;

const mockDialogThatConfirms: MatDialog = {
  open: () => ({ afterClosed: () => of({ confirmed: true }) }),
} as unknown as MatDialog;

const mockTaskConfig: TaskTypeConfigDto = {
  taskType: 'WINDOWS_DOMAIN_MAINTENANCE',
  defaultTimeMinutes: 90,
  odooTagIds: [1],
  odooTagNames: ['Mantenimiento'],
  ticketDescription: null,
  timesheetDescription: null,
  ondraOwnedHosts: [],
  updatedAt: '',
};

function makeMockTaskConfigService(config: TaskTypeConfigDto | null = mockTaskConfig): TaskConfigService {
  return { getAll: () => of(config ? [config] : []) } as unknown as TaskConfigService;
}

// ── Pure unit tests (no TestBed) ─────────────────────────────────────────────

describe('TaskDrawerComponent — pure unit tests', () => {
  let component: TaskDrawerComponent;

  const mockInfradoc = { getClientInfrastructure: () => of(null) } as any;
  const mockLogs = { create: () => of({}), update: () => of({}), get: () => throwError(() => ({ status: 404 })) } as any;
  const mockTasks = { updateStatus: () => of({}) } as any;

  beforeEach(() => {
    component = new TaskDrawerComponent(mockInfradoc, mockLogs, mockTasks, mockDialog, makeMockTaskConfigService(), mockOdooUrl);
    component.task = makeTask();
  });

  // ── drawerIconStyle ────────────────────────────────────────────────────────

  describe('drawerIconStyle()', () => {
    it('should return purple colors for SITE_VISIT', () => {
      component.task = makeTask({ type: 'SITE_VISIT' });
      const style = component.drawerIconStyle();
      expect(style.background).toBe('var(--purple-bg)');
      expect(style.borderColor).toBe('var(--purple-bd)');
      expect(style.color).toBe('var(--purple)');
    });

    it('should return purple colors for TERMINAL_MAINTENANCE', () => {
      component.task = makeTask({ type: 'TERMINAL_MAINTENANCE' });
      const style = component.drawerIconStyle();
      expect(style.background).toBe('var(--purple-bg)');
    });

    it('should return srv colors for WINDOWS_DOMAIN_MAINTENANCE', () => {
      component.task = makeTask({ type: 'WINDOWS_DOMAIN_MAINTENANCE' });
      const style = component.drawerIconStyle();
      expect(style.background).toBe('var(--srv-bg)');
      expect(style.borderColor).toBe('var(--srv-bd)');
      expect(style.color).toBe('var(--srv)');
    });
  });

  // ── detectIssues ──────────────────────────────────────────────────────────

  describe('detectIssues()', () => {
    it('retorna dcdiagError cuando un DC de WINDOWS_DOMAIN_MAINTENANCE tiene warning que empieza con ERROR', () => {
      const payload = makeWindowsDomainPayload({
        windows: {
          servers: [],
          domainControllers: [{
            is_dc: true, dc_name: 'DC01', domain: null, collected_at: '',
            repl_healthy: null, repl_failures: null, repl_partners: null, repl_max_age_hours: null,
            dns_test_pass: null, dns_service_ok: null, dns_srv_ok: null, dns_zone_count: null,
            sysvol_state_ok: null, sysvol_backlog: null, sysvol_replication: null,
            warnings: ['ERROR: LDAP timeout'],
          }],
        },
      });
      const issues = component.detectIssues(payload);
      expect(issues.dcdiagErrors.length).toBe(1);
      expect(issues.dcdiagErrors[0]).toBe('ERROR: LDAP timeout');
    });

    it('no marca dcdiag cuando WINDOWS_DOMAIN_MAINTENANCE no tiene warnings de error', () => {
      const payload = makeWindowsDomainPayload({ windows: { servers: [], domainControllers: [] } });
      const issues = component.detectIssues(payload);
      expect(issues.dcdiagErrors.length).toBe(0);
    });

    it('retorna veeamMissing false para WINDOWS_DOMAIN_MAINTENANCE (no hay sección veeam)', () => {
      const payload = makeWindowsDomainPayload();
      const issues = component.detectIssues(payload);
      expect(issues.veeamMissing).toBe(false);
    });

    it('retorna todo vacío para TerminalPayload (tipo no manejado)', () => {
      const payload = makeTerminalPayload();
      const issues = component.detectIssues(payload);
      expect(issues.dcdiagErrors.length).toBe(0);
      expect(issues.veeamMissing).toBe(false);
      expect(issues.emptyFields.length).toBe(0);
    });

  });

  // ── isActiveTask ──────────────────────────────────────────────────────────

  describe('isActiveTask', () => {
    it('should return true for PENDING', () => {
      component.task = makeTask({ status: 'PENDING' });
      expect(component.isActiveTask).toBe(true);
    });

    it('should return true for IN_PROGRESS', () => {
      component.task = makeTask({ status: 'IN_PROGRESS' });
      expect(component.isActiveTask).toBe(true);
    });

    it('should return false for DONE', () => {
      component.task = makeTask({ status: 'DONE' });
      expect(component.isActiveTask).toBe(false);
    });

    it('should return false for ESCALATED', () => {
      component.task = makeTask({ status: 'ESCALATED' });
      expect(component.isActiveTask).toBe(false);
    });

    it('should return false for NOT_DONE', () => {
      component.task = makeTask({ status: 'NOT_DONE' });
      expect(component.isActiveTask).toBe(false);
    });
  });

  // ── isConfigMissing ──────────────────────────────────────────────────────

  describe('isConfigMissing', () => {
    it('es true cuando taskConfig es null', () => {
      component.taskConfig = null;
      expect(component.isConfigMissing).toBe(true);
    });

    it('es true cuando falta defaultTimeMinutes aunque haya tags', () => {
      component.taskConfig = {
        taskType: 'SERVER_HOST_MAINTENANCE',
        defaultTimeMinutes: null,
        odooTagIds: [1],
        odooTagNames: ['Mantenimiento'],
        ticketDescription: null,
        timesheetDescription: null,
        ondraOwnedHosts: [],
        updatedAt: '',
      };
      expect(component.isConfigMissing).toBe(true);
    });

    it('es true cuando faltan tags aunque haya defaultTimeMinutes', () => {
      component.taskConfig = {
        taskType: 'SERVER_HOST_MAINTENANCE',
        defaultTimeMinutes: 90,
        odooTagIds: [],
        odooTagNames: [],
        ticketDescription: null,
        timesheetDescription: null,
        ondraOwnedHosts: [],
        updatedAt: '',
      };
      expect(component.isConfigMissing).toBe(true);
    });

    it('es false cuando hay defaultTimeMinutes y tags', () => {
      component.taskConfig = mockTaskConfig;
      expect(component.isConfigMissing).toBe(false);
    });

    it('para EXPIRATION_CONTROL es false sin tags si hay defaultTimeMinutes', () => {
      component.task = { ...makeTask(), type: 'EXPIRATION_CONTROL' };
      component.taskConfig = {
        taskType: 'EXPIRATION_CONTROL',
        defaultTimeMinutes: 30,
        odooTagIds: [],
        odooTagNames: [],
        ticketDescription: null,
        timesheetDescription: null,
        ondraOwnedHosts: [],
        updatedAt: '',
      };
      expect(component.isConfigMissing).toBe(false);
    });

    it('para EXPIRATION_CONTROL es true si falta defaultTimeMinutes', () => {
      component.task = { ...makeTask(), type: 'EXPIRATION_CONTROL' };
      component.taskConfig = {
        taskType: 'EXPIRATION_CONTROL',
        defaultTimeMinutes: null,
        odooTagIds: [],
        odooTagNames: [],
        ticketDescription: null,
        timesheetDescription: null,
        ondraOwnedHosts: [],
        updatedAt: '',
      };
      expect(component.isConfigMissing).toBe(true);
    });
  });

  // ── isUnassigned ─────────────────────────────────────────────────────────

  describe('isUnassigned', () => {
    it('es true cuando technicianId es null', () => {
      component.task = { ...makeTask(), technicianId: null };
      expect(component.isUnassigned).toBe(true);
    });

    it('es false cuando technicianId está asignado', () => {
      component.task = { ...makeTask(), technicianId: 'tech-1' };
      expect(component.isUnassigned).toBe(false);
    });
  });

  // ── canComplete ──────────────────────────────────────────────────────────

  describe('canComplete', () => {
    it('canComplete es false cuando taskConfig es null', () => {
      component.task = { ...makeTask(), status: 'IN_PROGRESS' };
      component['taskConfig'] = null;
      expect(component.canComplete).toBe(false);
    });

    it('canComplete es true cuando taskConfig tiene defaultTimeMinutes y tags', () => {
      component.task = { ...makeTask(), status: 'IN_PROGRESS' };
      component['taskConfig'] = {
        taskType: 'SERVER_HOST_MAINTENANCE',
        defaultTimeMinutes: 90,
        odooTagIds: [1],
        odooTagNames: ['Mantenimiento'],
        ticketDescription: null,
        timesheetDescription: null,
        ondraOwnedHosts: [],
        updatedAt: '',
      };
      expect(component.canComplete).toBe(true);
    });

    it('canComplete es false cuando faltan los tags aunque haya tiempo configurado', () => {
      component.task = { ...makeTask(), status: 'IN_PROGRESS' };
      component['taskConfig'] = {
        taskType: 'SERVER_HOST_MAINTENANCE',
        defaultTimeMinutes: 90,
        odooTagIds: [],
        odooTagNames: [],
        ticketDescription: null,
        timesheetDescription: null,
        ondraOwnedHosts: [],
        updatedAt: '',
      };
      expect(component.canComplete).toBe(false);
    });

    it('canComplete es false cuando la tarea no tiene técnico asignado', () => {
      component.task = { ...makeTask(), status: 'IN_PROGRESS', technicianId: null };
      component['taskConfig'] = mockTaskConfig;
      expect(component.canComplete).toBe(false);
    });
  });

  // ── onRequestSave ─────────────────────────────────────────────────────────

  describe('onRequestSave()', () => {
    let createSpy: jasmine.Spy;
    let updateSpy: jasmine.Spy;
    let updateStatusSpy: jasmine.Spy;
    let saveComponent: TaskDrawerComponent;

    beforeEach(() => {
      createSpy = jasmine.createSpy('create').and.returnValue(of({}));
      updateSpy = jasmine.createSpy('update').and.returnValue(of({}));
      updateStatusSpy = jasmine.createSpy('updateStatus').and.returnValue(of({}));
      saveComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: createSpy, update: updateSpy } as any,
        { updateStatus: updateStatusSpy } as any,
        mockDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
      );
      saveComponent.task = makeTask({ status: 'PENDING' });
    });

    it('llama a logsService.create con el payload correcto', () => {
      const payload = makeWindowsDomainPayload();

      saveComponent.onRequestSave(payload);

      expect(createSpy).toHaveBeenCalledWith('task-1', { payload });
    });

    it('transiciona a IN_PROGRESS cuando la tarea está en PENDING', () => {
      saveComponent.onRequestSave(makeWindowsDomainPayload());

      expect(updateStatusSpy).toHaveBeenCalledWith('task-1', { status: 'IN_PROGRESS' });
    });

    it('no llama a updateStatus si la tarea ya está en IN_PROGRESS', () => {
      saveComponent.task = makeTask({ status: 'IN_PROGRESS' });

      saveComponent.onRequestSave(makeWindowsDomainPayload());

      expect(updateStatusSpy).not.toHaveBeenCalled();
    });

    it('usa logsService.update cuando create falla con 409', () => {
      createSpy.and.returnValue(throwError(() => ({ status: 409 })));

      saveComponent.onRequestSave(makeWindowsDomainPayload());

      expect(updateSpy).toHaveBeenCalled();
      expect(updateStatusSpy).toHaveBeenCalledWith('task-1', { status: 'IN_PROGRESS' });
    });

    it('establece saveProgressMsg en éxito', () => {
      saveComponent.onRequestSave(makeWindowsDomainPayload());

      expect(saveComponent.saveProgressMsg).toBeTruthy();
      expect(saveComponent.saveProgressError).toBe('');
    });

    it('emite taskStatusChanged con IN_PROGRESS cuando transiciona desde PENDING', () => {
      const emitted: string[] = [];
      saveComponent.taskStatusChanged.subscribe(s => emitted.push(s));

      saveComponent.onRequestSave(makeWindowsDomainPayload());

      expect(emitted).toEqual(['IN_PROGRESS']);
    });

    it('no emite taskStatusChanged si la tarea ya está en IN_PROGRESS', () => {
      saveComponent.task = makeTask({ status: 'IN_PROGRESS' });
      const emitted: string[] = [];
      saveComponent.taskStatusChanged.subscribe(s => emitted.push(s));

      saveComponent.onRequestSave(makeWindowsDomainPayload());

      expect(emitted).toEqual([]);
    });

    it('establece saveProgressError si create falla con error distinto de 409', () => {
      createSpy.and.returnValue(throwError(() => ({ status: 500 })));

      saveComponent.onRequestSave(makeWindowsDomainPayload());

      expect(saveComponent.saveProgressError).toBeTruthy();
      expect(saveComponent.saveProgressMsg).toBe('');
    });
  });

  // ── assignTechnician() ───────────────────────────────────────────────────

  describe('assignTechnician()', () => {
    let assignSpy: jasmine.Spy;
    let assignComponent: TaskDrawerComponent;

    beforeEach(() => {
      assignSpy = jasmine.createSpy('assignTechnician').and.returnValue(of({
        id: 'task-1',
        technicianId: 'tech-2',
        technician: { id: 'tech-2', user: { id: 'u2', name: 'Enzo', email: 'enzo@ondra', avatarUrl: null } },
      }));
      assignComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}) } as any,
        { updateStatus: () => of({}), assignTechnician: assignSpy } as any,
        mockDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
      );
      assignComponent.task = makeTask({ technicianId: null });
    });

    it('llama a tasksService.assignTechnician con el id de la tarea y el técnico elegido', () => {
      assignComponent.assignTechnician('tech-2');
      expect(assignSpy).toHaveBeenCalledWith('task-1', 'tech-2');
    });

    it('isUnassigned pasa a false tras asignar', () => {
      expect(assignComponent.isUnassigned).toBe(true);
      assignComponent.assignTechnician('tech-2');
      expect(assignComponent.isUnassigned).toBe(false);
    });

    it('emite technicianAssigned con la tarea actualizada', () => {
      const emitted: Task[] = [];
      assignComponent.technicianAssigned.subscribe(t => emitted.push(t));
      assignComponent.assignTechnician('tech-2');
      expect(emitted.length).toBe(1);
      expect(emitted[0].technicianId).toBe('tech-2');
    });

    describe('cuando el request falla', () => {
      let snackSpy: jasmine.Spy;
      let failComponent: TaskDrawerComponent;

      beforeEach(() => {
        snackSpy = jasmine.createSpy('error');
        failComponent = new TaskDrawerComponent(
          { getClientInfrastructure: () => of(null) } as any,
          { create: () => of({}), update: () => of({}) } as any,
          {
            updateStatus: () => of({}),
            assignTechnician: () => throwError(() => ({ status: 403, error: { message: 'Forbidden resource' } })),
          } as any,
          mockDialog,
          makeMockTaskConfigService(),
          mockOdooUrl,
          undefined,
          undefined,
          undefined,
          { error: snackSpy } as any,
        );
        failComponent.task = makeTask({ technicianId: 'tech-1' });
      });

      it('muestra un toast de error', () => {
        failComponent.assignTechnician('tech-2');
        expect(snackSpy).toHaveBeenCalledWith('Forbidden resource');
      });

      it('mantiene el técnico anterior y no emite technicianAssigned', () => {
        const emitted: Task[] = [];
        failComponent.technicianAssigned.subscribe(t => emitted.push(t));
        failComponent.assignTechnician('tech-2');
        expect(failComponent.effectiveTechnicianId).toBe('tech-1');
        expect(emitted.length).toBe(0);
      });
    });
  });

  // ── loadExpirationDetail() ───────────────────────────────────────────────

  describe('ngOnChanges — sourcing de taskConfig por tipo', () => {
    const emptyInfra = { windowsVMs: [], domainControllers: [], linuxVMs: [], esxiHosts: [], nas: [], routers: [] };

    it('para EXPIRATION_CONTROL no llama a taskConfigService.getAll', () => {
      const getAllSpy = jasmine.createSpy('getAll');
      const notifComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(emptyInfra) } as any,
        { create: () => of({}), update: () => of({}), get: () => throwError(() => ({ status: 404 })) } as any,
        { updateStatus: () => of({}) } as any,
        mockDialog,
        { getAll: getAllSpy } as any,
        mockOdooUrl,
        { getExpirationByTaskId: () => of(null) } as any,
      );
      notifComponent.task = makeTask({ type: 'EXPIRATION_CONTROL' });

      notifComponent.ngOnChanges({ task: {} as any });

      expect(getAllSpy).not.toHaveBeenCalled();
    });

    it('para otros tipos sigue llamando a taskConfigService.getAll como antes', () => {
      const getAllSpy = jasmine.createSpy('getAll').and.returnValue(of([mockTaskConfig]));
      const notifComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(emptyInfra) } as any,
        { create: () => of({}), update: () => of({}), get: () => throwError(() => ({ status: 404 })) } as any,
        { updateStatus: () => of({}) } as any,
        mockDialog,
        { getAll: getAllSpy } as any,
        mockOdooUrl,
      );
      notifComponent.task = makeTask({ type: 'WINDOWS_DOMAIN_MAINTENANCE' });

      notifComponent.ngOnChanges({ task: {} as any });

      expect(getAllSpy).toHaveBeenCalled();
    });
  });

  describe('expirationCardState()', () => {
    const withDays = (daysUntil: number | null, itemName: string | null = 'acme.com') => {
      component.expirationDetail = { itemName, daysUntil } as any;
      return component.expirationCardState;
    };

    it('vencido o vence hoy → crit', () => {
      expect(withDays(-3)).toBe('crit');
      expect(withDays(0)).toBe('crit');
    });

    it('por vencer → warn', () => {
      expect(withDays(5)).toBe('warn');
    });

    it('ítem ya no vigente en InfraDoc o sin días → err', () => {
      expect(withDays(5, null)).toBe('err');
      expect(withDays(null)).toBe('err');
    });
  });

  describe('loadExpirationDetail()', () => {
    it('pide el detalle cuando el tipo es EXPIRATION_CONTROL', () => {
      const getDetailSpy = jasmine.createSpy('getExpirationByTaskId').and.returnValue(of({
        type: 'domain', sourceId: 'd1', expireDate: '2026-08-01', clientId: 'client-1',
        clientName: 'Acme', itemName: 'acme.com', daysUntil: 5, odooTicketId: 500,
      }));
      const notifComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}) } as any,
        { updateStatus: () => of({}) } as any,
        mockDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
        { getExpirationByTaskId: getDetailSpy } as any,
      );
      notifComponent.task = makeTask({ type: 'EXPIRATION_CONTROL' });

      notifComponent.loadExpirationDetail();

      expect(getDetailSpy).toHaveBeenCalledWith('task-1');
      expect(notifComponent.expirationDetail?.itemName).toBe('acme.com');
      expect(notifComponent.loadingExpirationDetail).toBe(false);
    });

    it('sintetiza taskConfig con defaultTimeMinutes del detalle en vez de leer taskConfigService', () => {
      const getDetailSpy = jasmine.createSpy('getExpirationByTaskId').and.returnValue(of({
        type: 'domain', sourceId: 'd1', expireDate: '2026-08-01', clientId: 'client-1',
        clientName: 'Acme', itemName: 'acme.com', daysUntil: 5, odooTicketId: 500,
        defaultTimeMinutes: 45,
      }));
      const getAllSpy = jasmine.createSpy('getAll');
      const notifComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}) } as any,
        { updateStatus: () => of({}) } as any,
        mockDialog,
        { getAll: getAllSpy } as any,
        mockOdooUrl,
        { getExpirationByTaskId: getDetailSpy } as any,
      );
      notifComponent.task = makeTask({ type: 'EXPIRATION_CONTROL' });

      notifComponent.loadExpirationDetail();

      expect(notifComponent.taskConfig?.defaultTimeMinutes).toBe(45);
      expect(notifComponent.taskConfig?.taskType).toBe('EXPIRATION_CONTROL');
      expect(getAllSpy).not.toHaveBeenCalled();
    });

    it('taskConfig queda null si el detalle no trae fila (ticket sin Task asociada)', () => {
      const getDetailSpy = jasmine.createSpy('getExpirationByTaskId').and.returnValue(of(null));
      const notifComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}) } as any,
        { updateStatus: () => of({}) } as any,
        mockDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
        { getExpirationByTaskId: getDetailSpy } as any,
      );
      notifComponent.task = makeTask({ type: 'EXPIRATION_CONTROL' });

      notifComponent.loadExpirationDetail();

      expect(notifComponent.taskConfig).toBeNull();
    });

    it('deja loadingExpirationDetail en false si falla', () => {
      const getDetailSpy = jasmine.createSpy('getExpirationByTaskId').and.returnValue(throwError(() => new Error('caído')));
      const notifComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}) } as any,
        { updateStatus: () => of({}) } as any,
        mockDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
        { getExpirationByTaskId: getDetailSpy } as any,
      );
      notifComponent.task = makeTask({ type: 'EXPIRATION_CONTROL' });

      notifComponent.loadExpirationDetail();

      expect(notifComponent.expirationDetail).toBeNull();
      expect(notifComponent.loadingExpirationDetail).toBe(false);
    });

    it('si falla la carga del detalle, el aviso dice que no se pudo cargar (no que falta configurar el tiempo)', () => {
      const getDetailSpy = jasmine.createSpy('getExpirationByTaskId').and.returnValue(throwError(() => new Error('caído')));
      const notifComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}) } as any,
        { updateStatus: () => of({}) } as any,
        mockDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
        { getExpirationByTaskId: getDetailSpy } as any,
      );
      notifComponent.task = makeTask({ type: 'EXPIRATION_CONTROL', technicianId: 'tech-1' });

      notifComponent.loadExpirationDetail();

      expect(notifComponent.expirationDetailError).toBe(true);
      expect(notifComponent.configWarningMessage).toContain('No se pudo cargar el detalle del vencimiento');
      expect(notifComponent.configWarningMessage).not.toContain('tiempo estimado');
    });

    it('limpia expirationDetailError al reintentar con éxito', () => {
      const getDetailSpy = jasmine.createSpy('getExpirationByTaskId').and.returnValues(
        throwError(() => new Error('caído')),
        of({ defaultTimeMinutes: 30 }),
      );
      const notifComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}) } as any,
        { updateStatus: () => of({}) } as any,
        mockDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
        { getExpirationByTaskId: getDetailSpy } as any,
      );
      notifComponent.task = makeTask({ type: 'EXPIRATION_CONTROL' });

      notifComponent.loadExpirationDetail();
      notifComponent.loadExpirationDetail();

      expect(notifComponent.expirationDetailError).toBe(false);
    });
  });

  // ── saveAndComplete — transición PENDING → IN_PROGRESS → DONE ────────────

  describe('saveAndComplete() via onRequestComplete()', () => {
    let createSpy: jasmine.Spy;
    let updateSpy: jasmine.Spy;
    let updateStatusSpy: jasmine.Spy;
    let completeComponent: TaskDrawerComponent;

    beforeEach(() => {
      createSpy = jasmine.createSpy('create').and.returnValue(of({}));
      updateSpy = jasmine.createSpy('update').and.returnValue(of({}));
      updateStatusSpy = jasmine.createSpy('updateStatus').and.returnValue(of({}));
      completeComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: createSpy, update: updateSpy } as any,
        { updateStatus: updateStatusSpy } as any,
        mockDialogThatConfirms,
        makeMockTaskConfigService(),
        mockOdooUrl,
      );
      completeComponent.taskConfig = mockTaskConfig;
    });

    it('hace doble transición PENDING → IN_PROGRESS → DONE cuando tarea está en PENDING', () => {
      completeComponent.task = makeTask({ status: 'PENDING' });

      completeComponent.onRequestComplete(makeWindowsDomainPayload());

      expect(updateStatusSpy.calls.count()).toBe(2);
      expect(updateStatusSpy.calls.argsFor(0)).toEqual(['task-1', { status: 'IN_PROGRESS' }]);
      expect(updateStatusSpy.calls.argsFor(1)).toEqual(['task-1', { status: 'DONE', timeSpentMinutes: 90 }]);
    });

    it('hace una sola transición IN_PROGRESS → DONE cuando tarea ya está en IN_PROGRESS', () => {
      completeComponent.task = makeTask({ status: 'IN_PROGRESS' });

      completeComponent.onRequestComplete(makeWindowsDomainPayload());

      expect(updateStatusSpy.calls.count()).toBe(1);
      expect(updateStatusSpy).toHaveBeenCalledWith('task-1', { status: 'DONE', timeSpentMinutes: 90 });
    });

    it('usa update() si create() falla con 409 al completar', () => {
      completeComponent.task = makeTask({ status: 'IN_PROGRESS' });
      createSpy.and.returnValue(throwError(() => ({ status: 409 })));

      completeComponent.onRequestComplete(makeWindowsDomainPayload());

      expect(updateSpy).toHaveBeenCalled();
      expect(updateStatusSpy).toHaveBeenCalledWith('task-1', { status: 'DONE', timeSpentMinutes: 90 });
    });

    it('al completar después de guardar progreso, sólo transiciona a DONE sin reintentar IN_PROGRESS', () => {
      completeComponent.task = makeTask({ status: 'PENDING' });

      completeComponent.onRequestSave(makeWindowsDomainPayload());
      updateStatusSpy.calls.reset();

      completeComponent.onRequestComplete(makeWindowsDomainPayload());

      expect(updateStatusSpy.calls.count()).toBe(1);
      expect(updateStatusSpy).toHaveBeenCalledWith('task-1', { status: 'DONE', timeSpentMinutes: 90 });
    });
  });

  describe('documentación de InfraDoc: inicio y cierre', () => {
    let drawer: TaskDrawerComponent;
    let logs: { create: jasmine.Spy; update: jasmine.Spy; recordDocStart: jasmine.Spy };
    let updateStatus: jasmine.Spy;
    let open: jasmine.Spy;
    let getUpsAssets: jasmine.Spy;
    let veeamGet: jasmine.Spy;
    let result: unknown;

    const gaps = (...missing: string[]) => [{ assetId: 1, hostName: 'NAS-01', missing, errors: [], warnings: [], checkedAt: 'x' }];
    const nasPayload = (...missing: string[]) =>
      ({ type: 'QNAP_MAINTENANCE', qnap: [{ deviceId: 1 }], notes: 'nota', docCheck: gaps(...missing) }) as unknown as MaintenancePayload;
    const useNas = (fresh: unknown) => { drawer.qnapForm = { refreshDocCheck: () => fresh } as any; };
    const dialogData = () => open.calls.mostRecent().args[1].data;

    beforeEach(() => {
      logs = {
        create: jasmine.createSpy('create').and.returnValue(of({})),
        update: jasmine.createSpy('update').and.returnValue(of({})),
        recordDocStart: jasmine.createSpy('recordDocStart').and.returnValue(of({ docGapStart: 5 })),
      };
      updateStatus = jasmine.createSpy('updateStatus').and.returnValue(of({}));
      result = null;
      open = jasmine.createSpy('open').and.callFake(() => ({ afterClosed: () => of(result) }));
      getUpsAssets = jasmine.createSpy('getUpsAssets').and.returnValue(of([]));
      veeamGet = jasmine.createSpy('get').and.returnValue(of({}));
      drawer = new TaskDrawerComponent(
        { getClientInfrastructure: () => NEVER, getUpsAssets } as any, { ...logs, get: () => NEVER } as any,
        { updateStatus } as any, { open } as any, makeMockTaskConfigService(), mockOdooUrl,
        undefined, undefined, undefined, undefined, { get: veeamGet } as any,
      );
      drawer.taskConfig = mockTaskConfig;
      drawer.task = makeTask({ type: 'QNAP_MAINTENANCE', status: 'PENDING' });
    });

    it('informa lo que faltaba al abrir y lo usa en el popup', () => {
      drawer.onDocLoaded(gaps('raid'));
      expect(logs.recordDocStart).toHaveBeenCalledOnceWith('task-1', { type: 'QNAP_MAINTENANCE', docCheck: gaps('raid') });
      useNas(of(gaps('raid', 'mac')));
      drawer.onRequestComplete(nasPayload('raid', 'mac', 'ip'));
      expect(dialogData().docGaps).toEqual({ groups: [{ name: 'NAS-01', items: ['RAID', 'MAC'] }], total: 2, start: 5 });
    });

    it('no informa si no puede trabajar la tarea, y un error no molesta', () => {
      drawer.userRole = 'COORDINATOR';
      drawer.onDocLoaded(gaps('raid'));
      drawer.userRole = 'TECHNICIAN';
      drawer.cycleClosed = true;
      drawer.onDocLoaded(gaps('raid'));
      drawer.cycleClosed = false;
      drawer.task = makeTask({ type: 'QNAP_MAINTENANCE', status: 'DONE' });
      drawer.onDocLoaded(gaps('raid'));
      drawer.task = makeTask({ type: 'QNAP_MAINTENANCE', technicianId: null });
      drawer.onDocLoaded(gaps('raid'));
      expect(logs.recordDocStart).not.toHaveBeenCalled();

      drawer.task = makeTask({ type: 'QNAP_MAINTENANCE' });
      logs.recordDocStart.and.returnValue(throwError(() => new Error('500')));
      expect(() => drawer.onDocLoaded(gaps('raid'))).not.toThrow();
    });

    it('al completar guarda la ficha releída y el resto tal como se cargó', () => {
      result = { confirmed: true, docGapReason: 'Sin factura' };
      useNas(of(gaps('raid')));
      drawer.onRequestComplete(nasPayload('raid', 'mac'));
      expect(logs.create).toHaveBeenCalledOnceWith('task-1', { payload: { ...nasPayload(), docCheck: gaps('raid') }, notes: 'nota' });
      expect(updateStatus.calls.allArgs()).toEqual([
        ['task-1', { status: 'IN_PROGRESS' }],
        ['task-1', { status: 'DONE', timeSpentMinutes: 90, docGapReason: 'Sin factura' }],
      ]);
    });

    it('si no se pudo releer sigue con la primera lectura', () => {
      for (const fresh of [of(null), throwError(() => new Error('down'))]) {
        useNas(fresh);
        drawer.onRequestComplete(nasPayload('raid', 'mac'));
        expect(dialogData().docGaps.total).toBe(2);
        expect(drawer.refreshingDoc).toBe(false);
      }
    });

    it('a los 20 segundos deja de esperar', fakeAsync(() => {
      useNas(NEVER);
      drawer.onRequestComplete(nasPayload('raid'));
      tick(19_999);
      expect(open).not.toHaveBeenCalled();
      expect(drawer.refreshingDoc).toBe(true);
      tick(1);
      expect(open).toHaveBeenCalledTimes(1);
      expect(drawer.refreshingDoc).toBe(false);
    }));

    it('mientras relee, otro clic en Completar no hace nada', () => {
      const fresh = new Subject<unknown>();
      const refreshDocCheck = jasmine.createSpy('refreshDocCheck').and.returnValue(fresh);
      drawer.qnapForm = { refreshDocCheck } as any;
      drawer.onRequestComplete(nasPayload('raid'));
      drawer.onRequestComplete(nasPayload('raid'));
      fresh.next(gaps());
      expect(refreshDocCheck).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenCalledTimes(1);
    });

    it('si se cambia de tarea o se cierra el drawer no abre el popup', () => {
      const fresh = new Subject<unknown>();
      useNas(fresh);
      drawer.onRequestComplete(nasPayload('raid'));
      drawer.task = makeTask({ id: 'task-2', type: 'QNAP_MAINTENANCE' });
      drawer.ngOnChanges({ task: {} as any });
      expect(drawer.refreshingDoc).toBe(false);
      fresh.next(gaps());

      drawer.taskConfig = mockTaskConfig;
      drawer.onRequestComplete(nasPayload('raid'));
      expect(drawer.refreshingDoc).toBe(true);
      drawer.ngOnDestroy();
      fresh.next(gaps());
      expect(open).not.toHaveBeenCalled();
    });

    it('el inicio de una tarea no pasa a la siguiente, aunque la respuesta llegue tarde', () => {
      const start = new Subject<{ docGapStart: number | null }>();
      logs.recordDocStart.and.returnValue(start);
      drawer.onDocLoaded(gaps('raid'));
      drawer.task = makeTask({ id: 'task-2', type: 'QNAP_MAINTENANCE', docGapStart: 3 });
      drawer.ngOnChanges({ task: {} as any });
      start.next({ docGapStart: 9 });
      drawer.taskConfig = mockTaskConfig;
      useNas(of(gaps('raid')));
      drawer.onRequestComplete(nasPayload('raid'));
      expect(dialogData().docGaps.start).toBe(3);
    });

    it('servidores, routers, UPS y Veeam también releen', () => {
      const check = (type: TaskType, form: Partial<TaskDrawerComponent>) => {
        drawer.task = makeTask({ type });
        Object.assign(drawer, form);
        open.calls.reset();
        drawer.onRequestComplete({ type, docCheck: undefined } as unknown as MaintenancePayload);
        expect(dialogData().docGaps.total).withContext(type).toBe(1);
      };
      const router = { missing: ['wan'], errors: [], warnings: [], labels: { wan: 'WAN' } };
      check('SERVER_HOST_MAINTENANCE', { serverHostForm: { refreshDocCheck: () => of([{ hostName: 'H', missing: ['cpu'] }]) } as any });
      check('ROUTER_MAINTENANCE', { routerForm: { refreshDocCheck: () => of(router) } as any });
      const upsRefresh = jasmine.createSpy('ups').and.returnValue(of([{ name: 'U', missing: ['mac'] }]));
      check('UPS_CONTROL', { upsControlForm: { refreshDocCheck: upsRefresh } as any });
      expect(getUpsAssets).toHaveBeenCalledOnceWith('client-1');
      check('VEEAM_BACKUP', { veeamForm: { refreshDocCheck: () => of({ missing: ['vm-not-in-vmware:X'] }) } as any });
      expect(veeamGet).toHaveBeenCalledOnceWith('task-1');
    });

    it('los demás tipos abren el popup directo y sin aviso', () => {
      drawer.task = makeTask();
      drawer.onRequestComplete(makeWindowsDomainPayload());
      expect(open).toHaveBeenCalledTimes(1);
      expect(dialogData().docGaps).toBeUndefined();
    });
  });

  // ── onRequestNotDone ─────────────────────────────────────────────────────

  describe('onRequestNotDone()', () => {
    let updateStatusSpy: jasmine.Spy;
    let notDoneComponent: TaskDrawerComponent;

    beforeEach(() => {
      updateStatusSpy = jasmine.createSpy('updateStatus').and.returnValue(of({}));
      notDoneComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}), get: () => throwError(() => ({ status: 404 })) } as any,
        { updateStatus: updateStatusSpy } as any,
        mockDialogThatConfirms,
        makeMockTaskConfigService(),
        mockOdooUrl,
      );
      notDoneComponent.task = makeTask({ status: 'IN_PROGRESS' });
      notDoneComponent.taskConfig = mockTaskConfig;
    });

    it('llama updateStatus con NOT_DONE cuando se confirma', () => {
      notDoneComponent.onRequestNotDone();

      expect(updateStatusSpy).toHaveBeenCalledWith('task-1', { status: 'NOT_DONE', reason: undefined });
    });

    it('pasa el reason del diálogo a updateStatus cuando hay motivo', () => {
      const dialogWithReason = {
        open: () => ({ afterClosed: () => of({ confirmed: true, reason: 'Sin horas disponibles' }) }),
      } as unknown as MatDialog;
      const reasonComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}), get: () => throwError(() => ({ status: 404 })) } as any,
        { updateStatus: updateStatusSpy } as any,
        dialogWithReason,
        makeMockTaskConfigService(),
        mockOdooUrl,
      );
      reasonComponent.task = makeTask({ status: 'IN_PROGRESS' });
      reasonComponent.taskConfig = mockTaskConfig;

      reasonComponent.onRequestNotDone();

      expect(updateStatusSpy).toHaveBeenCalledWith('task-1', { status: 'NOT_DONE', reason: 'Sin horas disponibles' });
    });

    it('no llama updateStatus si el diálogo es cancelado (retorna null)', () => {
      const cancelDialog = {
        open: () => ({ afterClosed: () => of(null) }),
      } as unknown as MatDialog;
      const cancelComponent = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(null) } as any,
        { create: () => of({}), update: () => of({}), get: () => throwError(() => ({ status: 404 })) } as any,
        { updateStatus: updateStatusSpy } as any,
        cancelDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
      );
      cancelComponent.task = makeTask({ status: 'IN_PROGRESS' });
      cancelComponent.taskConfig = mockTaskConfig;

      cancelComponent.onRequestNotDone();

      expect(updateStatusSpy).not.toHaveBeenCalled();
    });
  });

  // ── odoo ticket getters ───────────────────────────────────────────────────

  describe('odooLabel / odooLink', () => {
    it('odooLabel retorna el ID formateado cuando odooTicketId está definido', () => {
      component.task = makeTask({ odooTicketId: 5137 });
      expect(component.odooLabel).toBe('#05137');
    });

    it('odooLabel retorna null cuando odooTicketId es null', () => {
      component.task = makeTask({ odooTicketId: null });
      expect(component.odooLabel).toBeNull();
    });

    it('odooLink retorna null cuando odooTicketId es null', () => {
      component.task = makeTask({ odooTicketId: null });
      expect(component.odooLink).toBeNull();
    });

    it('odooLink contiene el id cuando odooTicketId está definido', () => {
      component.task = makeTask({ odooTicketId: 5174 });
      expect(component.odooLink).toContain('5174');
    });
  });

  // ── loadInfrastructure — log loading ────────────────────────────────────────

  describe('loadInfrastructure() — log loading', () => {
    const mockInfra = { esxiHosts: [], windowsVMs: [], domainControllers: [], linuxVMs: [], nas: [], routers: [] };
    const mockLogPayload: WindowsDomainPayload = {
      type: 'WINDOWS_DOMAIN_MAINTENANCE',
      windows: { servers: [], domainControllers: [] },
    };

    let infradocSpy: jasmine.Spy;
    let getLogSpy: jasmine.Spy;
    let loadComponent: TaskDrawerComponent;

    beforeEach(() => {
      infradocSpy = jasmine.createSpy('getClientInfrastructure').and.returnValue(of(mockInfra));
      getLogSpy   = jasmine.createSpy('get');
      loadComponent = new TaskDrawerComponent(
        { getClientInfrastructure: infradocSpy } as any,
        { create: () => of({}), update: () => of({}), get: getLogSpy } as any,
        { updateStatus: () => of({}) } as any,
        mockDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
      );
      loadComponent.task = makeTask();
    });

    it('asigna savedPayload con el payload del log cuando el log existe', () => {
      getLogSpy.and.returnValue(of({ id: 'log-1', taskId: 'task-1', technicianId: 'tech-1', payload: mockLogPayload, registeredAt: '2026-05-31' }));

      loadComponent.loadInfrastructure();

      expect(loadComponent.savedPayload).toBe(mockLogPayload);
    });

    it('asigna savedPayload null cuando el log devuelve 404', () => {
      getLogSpy.and.returnValue(throwError(() => ({ status: 404 })));

      loadComponent.loadInfrastructure();

      expect(loadComponent.savedPayload).toBeNull();
      expect(loadComponent.infraError).toBe('');
    });

    it('muestra infraError y pone loadingInfra en false cuando el log falla con 500', () => {
      getLogSpy.and.returnValue(throwError(() => ({ status: 500 })));

      loadComponent.loadInfrastructure();

      expect(loadComponent.loadingInfra).toBeFalse();
      expect(loadComponent.infraError).toBeTruthy();
    });

    it('pone loadingInfra en false sólo después de que el log también resuelve', () => {
      getLogSpy.and.returnValue(of({ id: 'l1', taskId: 't1', technicianId: 't1', payload: mockLogPayload, registeredAt: '2026' }));

      loadComponent.loadInfrastructure();

      expect(loadComponent.loadingInfra).toBeFalse();
      expect(loadComponent.infrastructure).not.toBeNull();
    });

    it('asigna infrastructure e savedPayload de forma atómica', () => {
      getLogSpy.and.returnValue(of({ id: 'l1', taskId: 't1', technicianId: 't1', payload: mockLogPayload, registeredAt: '2026' }));

      loadComponent.loadInfrastructure();

      expect(loadComponent.infrastructure).not.toBeNull();
      expect(loadComponent.savedPayload).toBe(mockLogPayload);
    });

    it('asigna infraError y pone loadingInfra en false cuando infradoc falla', () => {
      infradocSpy.and.returnValue(throwError(() => ({ status: 503 })));

      loadComponent.loadInfrastructure();

      expect(loadComponent.loadingInfra).toBeFalse();
      expect(loadComponent.infraError).toBeTruthy();
    });
  });

  // ── Desvíos detectados ───────────────────────────────────────────────────

  describe('desvíos detectados', () => {
    const emptyInfra = { windowsVMs: [], domainControllers: [], linuxVMs: [], esxiHosts: [], nas: [], routers: [] };

    function makeDeviationComponent(overrides: {
      deviations?: any[];
      deviationsError?: boolean;
      signals?: any[];
      updateStatusSpy?: jasmine.Spy;
      toastOkSpy?: jasmine.Spy;
      toastErrorSpy?: jasmine.Spy;
    } = {}): TaskDrawerComponent {
      const getByTaskIdSpy = jasmine.createSpy('getByTaskId').and.returnValue(
        overrides.deviationsError
          ? throwError(() => ({ status: 500 }))
          : of(overrides.deviations ?? []),
      );
      const c = new TaskDrawerComponent(
        { getClientInfrastructure: () => of(emptyInfra) } as any,
        mockLogs,
        mockTasks,
        mockDialog,
        makeMockTaskConfigService(),
        mockOdooUrl,
        undefined,
        { getByTaskId: getByTaskIdSpy, updateStatus: overrides.updateStatusSpy ?? jasmine.createSpy('updateStatus') } as any,
        { getAvailableSignals: () => of(overrides.signals ?? []) } as any,
        { ok: overrides.toastOkSpy ?? jasmine.createSpy('ok'), error: overrides.toastErrorSpy ?? jasmine.createSpy('error') } as any,
      );
      c.task = makeTask();
      c.ngOnChanges({ task: {} as any });
      return c;
    }

    it('carga solo las detecciones PENDING al cambiar de tarea', () => {
      const c = makeDeviationComponent({
        deviations: [
          { id: 'd1', status: 'PENDING' },
          { id: 'd2', status: 'CONFIRMED' },
        ],
      });
      expect(c.pendingDeviations.map(d => d.id)).toEqual(['d1']);
    });

    it('deja pendingDeviations en [] si falla la carga', () => {
      const c = makeDeviationComponent({ deviationsError: true });
      expect(c.pendingDeviations).toEqual([]);
    });

    it('agrupa las detecciones no-PENDING en resolvedDeviations', () => {
      const c = makeDeviationComponent({
        deviations: [
          { id: 'd1', status: 'PENDING' },
          { id: 'd2', status: 'CONFIRMED' },
          { id: 'd3', status: 'DISMISSED' },
        ],
      });
      expect(c.resolvedDeviations.map(d => d.id)).toEqual(['d2', 'd3']);
    });

    it('emite deviationsChanged con todas las detecciones al cargar', () => {
      const emitted: any[] = [];
      const c = makeDeviationComponent({
        deviations: [{ id: 'd1', status: 'PENDING' }, { id: 'd2', status: 'CONFIRMED' }],
      });
      c.deviationsChanged.subscribe(v => emitted.push(v));
      c.ngOnChanges({ task: {} as any });
      expect(emitted[0].map((d: any) => d.id)).toEqual(['d1', 'd2']);
    });

    it('deviationStatusLabel muestra el ticket si está CONFIRMED', () => {
      const c = makeDeviationComponent();
      expect(c.deviationStatusLabel({ status: 'CONFIRMED', odooTicketId: 123 } as any)).toBe('Ticket #123 creado');
    });

    it('deviationTicketUrl: link al ticket de Odoo si está CONFIRMED con ticket', () => {
      const c = makeDeviationComponent();
      expect(c.deviationTicketUrl({ status: 'CONFIRMED', odooTicketId: 123 } as any))
        .toBe('https://ondra.odoo.com/odoo/helpdesk/7/tickets/123');
      expect(c.deviationTicketUrl({ status: 'DISMISSED', odooTicketId: null } as any)).toBeNull();
    });

    it('deviationStatusLabel muestra "Descartado" si está DISMISSED', () => {
      const c = makeDeviationComponent();
      expect(c.deviationStatusLabel({ status: 'DISMISSED', odooTicketId: null } as any)).toBe('Descartado');
    });

    it('deviationSignalLabel devuelve el label de la señal registrada', () => {
      const c = makeDeviationComponent({
        signals: [{ taskType: 'WINDOWS_DOMAIN_MAINTENANCE', key: 'sig1', label: 'Mi señal', valueType: 'number' }],
      });
      expect(c.deviationSignalLabel({ taskType: 'WINDOWS_DOMAIN_MAINTENANCE', signalKey: 'sig1' } as any)).toBe('Mi señal');
    });

    it('deviationSignalLabel devuelve el signalKey si no encuentra la señal', () => {
      const c = makeDeviationComponent({ signals: [] });
      expect(c.deviationSignalLabel({ taskType: 'WINDOWS_DOMAIN_MAINTENANCE', signalKey: 'sig1' } as any)).toBe('sig1');
    });

    it('deviationValueDisplay muestra el valor numérico', () => {
      const c = makeDeviationComponent();
      expect(c.deviationValueDisplay({ detectedValueNumber: 95, detectedValueBoolean: null } as any)).toBe('95');
    });

    it('deviationValueDisplay muestra Sí/No para un valor booleano', () => {
      const c = makeDeviationComponent();
      expect(c.deviationValueDisplay({ detectedValueNumber: null, detectedValueBoolean: true } as any)).toBe('Sí');
    });

    it('confirmDeviation llama a updateStatus con CONFIRMED y sacar la fila de pendingDeviations', () => {
      const updateStatusSpy = jasmine.createSpy('updateStatus').and.returnValue(of({ odooTicketId: 123 }));
      const c = makeDeviationComponent({
        deviations: [{ id: 'd1', status: 'PENDING', taskType: 'VEEAM_BACKUP', signalKey: 'anyVmWithoutBackup' }],
        updateStatusSpy,
      });

      c.confirmDeviation(c.pendingDeviations[0]);

      expect(updateStatusSpy).toHaveBeenCalledWith('d1', 'CONFIRMED');
      expect(c.pendingDeviations).toEqual([]);
      expect(c.resolvedDeviations[0].odooTicketId).toBe(123);
    });

    it('confirmDeviation muestra un toast con el número de ticket y la señal al confirmar', () => {
      const updateStatusSpy = jasmine.createSpy('updateStatus').and.returnValue(of({ odooTicketId: 123 }));
      const toastOkSpy = jasmine.createSpy('ok');
      const c = makeDeviationComponent({
        deviations: [{ id: 'd1', status: 'PENDING', taskType: 'VEEAM_BACKUP', signalKey: 'anyVmWithoutBackup' }],
        signals: [{ taskType: 'VEEAM_BACKUP', key: 'anyVmWithoutBackup', label: 'Alguna VM sin backup', valueType: 'boolean' }],
        updateStatusSpy,
        toastOkSpy,
      });

      c.confirmDeviation(c.pendingDeviations[0]);

      expect(toastOkSpy).toHaveBeenCalledWith(
        jasmine.stringMatching(/Alguna VM sin backup/), jasmine.objectContaining({ label: '#00123' }),
      );
    });

    it('isProcessingDeviation es true mientras la llamada está en curso y false al resolver', () => {
      const pending$ = new Subject<any>();
      const updateStatusSpy = jasmine.createSpy('updateStatus').and.returnValue(pending$);
      const c = makeDeviationComponent({
        deviations: [{ id: 'd1', status: 'PENDING' }],
        updateStatusSpy,
      });
      const deviation = c.pendingDeviations[0];

      expect(c.isProcessingDeviation(deviation)).toBe(false);
      c.confirmDeviation(deviation);
      expect(c.isProcessingDeviation(deviation)).toBe(true);

      pending$.next({ odooTicketId: 1 });
      pending$.complete();

      expect(c.isProcessingDeviation(deviation)).toBe(false);
    });

    it('dismissDeviation llama a updateStatus con DISMISSED y sacar la fila de pendingDeviations', () => {
      const updateStatusSpy = jasmine.createSpy('updateStatus').and.returnValue(of({}));
      const c = makeDeviationComponent({
        deviations: [{ id: 'd1', status: 'PENDING' }],
        updateStatusSpy,
      });

      c.dismissDeviation(c.pendingDeviations[0]);

      expect(updateStatusSpy).toHaveBeenCalledWith('d1', 'DISMISSED');
      expect(c.pendingDeviations).toEqual([]);
      expect(c.resolvedDeviations.length).toBe(1);
    });

    it('emite deviationsChanged al confirmar', () => {
      const updateStatusSpy = jasmine.createSpy('updateStatus').and.returnValue(of({ odooTicketId: 1, id: 'd1', status: 'CONFIRMED' }));
      const c = makeDeviationComponent({ deviations: [{ id: 'd1', status: 'PENDING' }], updateStatusSpy });
      const emitted: any[] = [];
      c.deviationsChanged.subscribe(v => emitted.push(v));

      c.confirmDeviation(c.pendingDeviations[0]);

      expect(emitted[emitted.length - 1].length).toBe(1);
    });

    it('si updateStatus falla, no sacar la fila, limpiar isProcessingDeviation y mostrar un toast de error', () => {
      const updateStatusSpy = jasmine.createSpy('updateStatus').and.returnValue(throwError(() => ({ status: 500 })));
      const toastErrorSpy = jasmine.createSpy('error');
      const c = makeDeviationComponent({
        deviations: [{ id: 'd1', status: 'PENDING' }],
        updateStatusSpy,
        toastErrorSpy,
      });
      const deviation = c.pendingDeviations[0];

      c.confirmDeviation(deviation);

      expect(c.pendingDeviations.length).toBe(1);
      expect(c.isProcessingDeviation(deviation)).toBe(false);
      expect(toastErrorSpy).toHaveBeenCalledWith(jasmine.any(String));
    });
  });
});

// ── Template tests (TestBed) ─────────────────────────────────────────────────

describe('TaskDrawerComponent — template tests', () => {
  let component: TaskDrawerComponent;
  let fixture: ComponentFixture<TaskDrawerComponent>;
  const veeamControlMock = jasmine.createSpyObj<VeeamControlService>('VeeamControlService', { get: of({
    servers: [], vmwareAvailable: false, hosts: [], infradocVms: [], restore: { cycle: 1, tested: [], last: null }, jobs: [], outsideVms: [], docMissing: [],
  }) });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [TaskDrawerComponent, DrawerShellComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: InfradocService, useValue: { getClientInfrastructure: () => of(null), getSecurityLicenses: () => of([]), getUpsAssets: () => of([]) } },
        { provide: MaintenanceLogsService, useValue: { create: () => of({}), update: () => of({}), get: () => throwError(() => ({ status: 404 })) } },
        { provide: TasksService, useValue: { updateStatus: () => of({}) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(false) }) } },
        { provide: TaskConfigService, useValue: { getAll: () => of([mockTaskConfig]) } },
        { provide: OdooUrlService, useValue: mockOdooUrl },
        { provide: NotificationsService, useValue: { getExpirationByTaskId: () => of(null) } },
        { provide: MaintenanceDeviationsService, useValue: { getByTaskId: () => of([]), updateStatus: () => of({}) } },
        { provide: DeviationRulesService, useValue: { getAvailableSignals: () => of([]) } },
        { provide: ToastService, useValue: { ok: () => undefined, error: () => undefined } },
        { provide: VeeamControlService, useValue: veeamControlMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TaskDrawerComponent);
    component = fixture.componentInstance;
  });

  describe('control Veeam', () => {
    function openTask(type: TaskType, status: TaskStatus = 'PENDING'): void {
      const infradoc = TestBed.inject(InfradocService) as unknown as { getClientInfrastructure: () => unknown };
      infradoc.getClientInfrastructure = () => of({ esxiHosts: [], windowsVMs: [], domainControllers: [], linuxVMs: [], nas: [] });
      component.task = makeTask({ type, status, scheduledDate: futureDate(10) });
      component.ngOnChanges({ task: new SimpleChange(undefined, component.task, true) });
    }

    it('tarea VEEAM_BACKUP activa pide el control al backend', () => {
      veeamControlMock.get.calls.reset();
      openTask('VEEAM_BACKUP');
      expect(veeamControlMock.get).toHaveBeenCalledWith('task-1');
    });

    it('otro tipo de tarea no lo pide', () => {
      veeamControlMock.get.calls.reset();
      openTask('QNAP_MAINTENANCE');
      expect(veeamControlMock.get).not.toHaveBeenCalled();
    });

    it('mientras lee Veeam no se puede completar', () => {
      const pending = new Subject<VeeamControl>();
      veeamControlMock.get.and.returnValue(pending.asObservable());
      component.userRole = 'TECHNICIAN';
      openTask('VEEAM_BACKUP');
      component.taskConfig = { ...mockTaskConfig, taskType: 'VEEAM_BACKUP', defaultTimeMinutes: 60, odooTagIds: [1] };
      expect(component.loadingVeeamControl).toBeTrue();
      expect(component.canComplete).toBeFalse();
      pending.next({ servers: [], vmwareAvailable: false, hosts: [], infradocVms: [], restore: { cycle: 1, tested: [], last: null }, jobs: [], outsideVms: [], docMissing: [] });
      expect(component.canComplete).toBeTrue();
      veeamControlMock.get.and.returnValue(of({ servers: [], vmwareAvailable: false, hosts: [], infradocVms: [], restore: { cycle: 1, tested: [], last: null }, jobs: [], outsideVms: [], docMissing: [] }));
    });

    it('al cambiar de tarea, la respuesta o el error de la anterior no tocan la nueva', () => {
      const first = new Subject<VeeamControl>();
      veeamControlMock.get.and.returnValue(first.asObservable());
      openTask('VEEAM_BACKUP');
      veeamControlMock.get.and.returnValue(of({ servers: [], vmwareAvailable: false, hosts: [], infradocVms: [], restore: { cycle: 1, tested: [], last: null }, jobs: [], outsideVms: [], docMissing: [] }));
      openTask('VEEAM_BACKUP', 'DONE'); // tarea cerrada: no pide nada
      expect(component.loadingVeeamControl).toBeFalse();
      first.error(new Error('timeout'));
      expect(component.loadingVeeamControl).toBeFalse();
      expect(first.observed).toBeFalse();
    });

    it('tarea cerrada (solo lectura) no lo pide', () => {
      veeamControlMock.get.calls.reset();
      openTask('VEEAM_BACKUP', 'DONE');
      expect(veeamControlMock.get).not.toHaveBeenCalled();
    });
  });

  function setupWithType(type: TaskType, status: TaskStatus = 'PENDING'): void {
    component.task = makeTask({ type, status, scheduledDate: futureDate(10) });
    fixture.detectChanges();
  }

  function findButton(text: string): HTMLButtonElement | null {
    const buttons = fixture.nativeElement.querySelectorAll('.d-footer button');
    return Array.from(buttons).find(
      (b: any) => b.textContent?.trim().includes(text)
    ) as HTMLButtonElement ?? null;
  }

  // ── Footer buttons ─────────────────────────────────────────────────────────

  describe('footer buttons', () => {
    it('should render "Completar mantenimiento" button for WINDOWS_DOMAIN_MAINTENANCE', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      const btn = findButton('Completar mantenimiento');
      expect(btn).toBeTruthy();
    });

    it('should render "Guardar progreso" button for WINDOWS_DOMAIN_MAINTENANCE', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      const btn = findButton('Guardar progreso');
      expect(btn).toBeTruthy();
    });

    it('should render "Completar mantenimiento" button for SERVER_HOST_MAINTENANCE', () => {
      setupWithType('SERVER_HOST_MAINTENANCE');
      const btn = findButton('Completar mantenimiento');
      expect(btn).toBeTruthy();
    });

    it('should render "Guardar progreso" button for SERVER_HOST_MAINTENANCE', () => {
      setupWithType('SERVER_HOST_MAINTENANCE');
      const btn = findButton('Guardar progreso');
      expect(btn).toBeTruthy();
    });

    it('should render "Marcar visita como realizada" for TERMINAL_MAINTENANCE', () => {
      setupWithType('TERMINAL_MAINTENANCE');
      const btn = findButton('Marcar visita como realizada');
      expect(btn).toBeTruthy();
    });

    it('should render "Marcar visita como realizada" for SITE_VISIT', () => {
      setupWithType('SITE_VISIT');
      const btn = findButton('Marcar visita como realizada');
      expect(btn).toBeTruthy();
    });

    it('should render "No realizada" button for SITE_VISIT when role is ADMIN', () => {
      component.userRole = 'ADMIN';
      setupWithType('SITE_VISIT');
      const btn = findButton('No realizada');
      expect(btn).toBeTruthy();
    });

    it('should render "Completar mantenimiento" button for ROUTER_MAINTENANCE', () => {
      setupWithType('ROUTER_MAINTENANCE');
      const btn = findButton('Completar mantenimiento');
      expect(btn).toBeTruthy();
    });

    it('should render "Guardar progreso" button for ROUTER_MAINTENANCE', () => {
      setupWithType('ROUTER_MAINTENANCE');
      const btn = findButton('Guardar progreso');
      expect(btn).toBeTruthy();
    });

    it('should render "Completar control" for AV_CONTROL', () => {
      setupWithType('AV_CONTROL');
      const btn = findButton('Completar control');
      expect(btn).toBeTruthy();
    });

    it('should render "Guardar progreso" button for AV_CONTROL', () => {
      setupWithType('AV_CONTROL');
      const btn = findButton('Guardar progreso');
      expect(btn).toBeTruthy();
    });

    it('should render "Completar control" for UPS_CONTROL', () => {
      setupWithType('UPS_CONTROL');
      const btn = findButton('Completar control');
      expect(btn).toBeTruthy();
    });

    it('should render "Guardar progreso" button for UPS_CONTROL', () => {
      setupWithType('UPS_CONTROL');
      const btn = findButton('Guardar progreso');
      expect(btn).toBeTruthy();
    });

    it('should render read-only footer with "Cerrar" only when task is DONE', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE', 'DONE');
      const footer = fixture.nativeElement.querySelector('.d-footer');
      expect(footer).toBeTruthy();
      expect(findButton('Cerrar')).toBeTruthy();
    });

    it('should NOT render edit buttons when task is DONE', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE', 'DONE');
      expect(findButton('Completar mantenimiento')).toBeFalsy();
      expect(findButton('Guardar progreso')).toBeFalsy();
    });
  });

  // ── Read-only mode ─────────────────────────────────────────────────────────

  describe('read-only mode', () => {
    it('should show .d-readonly banner when task is DONE', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE', 'DONE');
      const banner = fixture.nativeElement.querySelector('.d-readonly');
      expect(banner).toBeTruthy();
    });

    it('should show .d-readonly banner when task is ESCALATED', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE', 'ESCALATED');
      const banner = fixture.nativeElement.querySelector('.d-readonly');
      expect(banner).toBeTruthy();
    });

    it('should show .d-readonly banner when task is NOT_DONE', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE', 'NOT_DONE');
      const banner = fixture.nativeElement.querySelector('.d-readonly');
      expect(banner).toBeTruthy();
    });

    it('should NOT show .d-readonly banner for PENDING task', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE', 'PENDING');
      const banner = fixture.nativeElement.querySelector('.d-readonly');
      expect(banner).toBeFalsy();
    });

    it('should NOT show .d-readonly banner for IN_PROGRESS task', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE', 'IN_PROGRESS');
      const banner = fixture.nativeElement.querySelector('.d-readonly');
      expect(banner).toBeFalsy();
    });
  });

  // ── Advertencia de configuración faltante ──────────────────────────────────

  describe('advertencia de configuración faltante', () => {
    function setConfig(config: TaskTypeConfigDto | null): void {
      component.taskConfig = config;
      fixture.detectChanges();
    }

    it('muestra el banner cuando falta el tiempo predefinido', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      setConfig({ ...mockTaskConfig, defaultTimeMinutes: null });
      expect(fixture.nativeElement.querySelector('.d-config-warn')).toBeTruthy();
    });

    it('muestra el banner cuando faltan los tags', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      setConfig({ ...mockTaskConfig, odooTagIds: [], odooTagNames: [] });
      expect(fixture.nativeElement.querySelector('.d-config-warn')).toBeTruthy();
    });

    it('no muestra el banner cuando el tipo de tarea está totalmente configurado', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      setConfig(mockTaskConfig);
      expect(fixture.nativeElement.querySelector('.d-config-warn')).toBeFalsy();
    });

    it('no muestra el banner en una tarea de solo lectura aunque falte configuración', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE', 'DONE');
      setConfig({ ...mockTaskConfig, defaultTimeMinutes: null });
      expect(fixture.nativeElement.querySelector('.d-config-warn')).toBeFalsy();
    });

    it('deshabilita "Guardar progreso" cuando falta la configuración', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      setConfig({ ...mockTaskConfig, defaultTimeMinutes: null });
      const btn = findButton('Guardar progreso');
      expect(btn).toBeTruthy();
      expect(btn!.disabled).toBe(true);
    });

    it('habilita "Guardar progreso" cuando la configuración está completa', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      setConfig(mockTaskConfig);
      const btn = findButton('Guardar progreso');
      expect(btn!.disabled).toBe(false);
    });

    it('deshabilita "Completar mantenimiento" cuando faltan los tags aunque haya tiempo', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      setConfig({ ...mockTaskConfig, odooTagIds: [], odooTagNames: [] });
      const btn = findButton('Completar mantenimiento');
      expect(btn!.disabled).toBe(true);
    });
  });

  // ── Header ─────────────────────────────────────────────────────────────────

  describe('header', () => {
    it('should render client name in .d-client', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      const el = fixture.nativeElement.querySelector('.d-client');
      expect(el).toBeTruthy();
      expect(el.textContent).toContain('Acme Corp');
    });

    it('should render type label as badge chip in header', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      const el = fixture.nativeElement.querySelector('.d-hdr .badge');
      expect(el).toBeTruthy();
      // The label for WINDOWS_DOMAIN_MAINTENANCE from task-labels
      expect(el.textContent.trim()).toBeTruthy();
    });

    it('should render .d-icon element', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      const el = fixture.nativeElement.querySelector('.d-icon');
      expect(el).toBeTruthy();
    });

    it('renderiza el link del ticket en el header cuando odooTicketId está definido', () => {
      component.task = makeTask({ odooTicketId: 5137, scheduledDate: futureDate(10) });
      fixture.detectChanges();
      const link = fixture.nativeElement.querySelector('.d-odoo-link');
      expect(link).toBeTruthy();
      expect(link.textContent.trim()).toBe('#05137');
    });

    it('no renderiza el link del ticket cuando odooTicketId es null', () => {
      component.task = makeTask({ odooTicketId: null, scheduledDate: futureDate(10) });
      fixture.detectChanges();
      const link = fixture.nativeElement.querySelector('.d-odoo-link');
      expect(link).toBeNull();
    });
  });

  // ── Form routing ───────────────────────────────────────────────────────────

  describe('form routing', () => {
    it('no muestra app-maintenance-form para ROUTER_MAINTENANCE', () => {
      setupWithType('ROUTER_MAINTENANCE');
      const form = fixture.nativeElement.querySelector('app-maintenance-form');
      expect(form).toBeNull();
    });
  });

  // ── Progress messages ──────────────────────────────────────────────────────

  describe('progress messages', () => {
    it('should show saveProgressMsg in footer when set', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      component.saveProgressMsg = 'Progreso guardado.';
      fixture.detectChanges();
      const el = fixture.nativeElement.querySelector('.d-footer__ok');
      expect(el).toBeTruthy();
      expect(el.textContent).toContain('Progreso guardado.');
    });

    it('should show saveProgressError in footer when set', () => {
      setupWithType('WINDOWS_DOMAIN_MAINTENANCE');
      component.saveProgressError = 'No se pudo guardar el progreso.';
      fixture.detectChanges();
      const errors = fixture.nativeElement.querySelectorAll('.d-footer__err');
      const msgs = Array.from(errors).map((e: any) => e.textContent?.trim());
      expect(msgs.some(m => m?.includes('No se pudo guardar'))).toBe(true);
    });
  });

  // ── Visibilidad de acciones según rol ──────────────────────────────────────

  describe('visibilidad de acciones según rol', () => {
    function setup(role: UserRole, cycleClosed = false): ComponentFixture<TaskDrawerComponent> {
      const fix = TestBed.createComponent(TaskDrawerComponent);
      fix.componentInstance.task = makeTask({ type: 'WINDOWS_DOMAIN_MAINTENANCE', scheduledDate: futureDate(10) });
      fix.componentInstance.userRole    = role;
      fix.componentInstance.cycleClosed = cycleClosed;
      fix.detectChanges();
      return fix;
    }

    it('TECHNICIAN ve el botón de completar', () => {
      const fix = setup('TECHNICIAN');
      const btn = fix.nativeElement.querySelector('[data-testid="btn-complete"]');
      expect(btn).toBeTruthy();
    });

    it('COORDINATOR no ve botones de acción', () => {
      const fix = setup('COORDINATOR');
      const btn = fix.nativeElement.querySelector('[data-testid="btn-complete"]');
      expect(btn).toBeFalsy();
    });

    it('ciclo cerrado oculta todos los botones de acción', () => {
      const fix = setup('ADMIN', true);
      expect(fix.nativeElement.querySelector('[data-testid="btn-complete"]')).toBeFalsy();
      expect(fix.nativeElement.querySelector('[data-testid="btn-delete"]')).toBeFalsy();
    });
  });

  // ── canMarkNotDone ──────────────────────────────────────────────────────────

  describe('canMarkNotDone', () => {
    function setup(role: UserRole): ComponentFixture<TaskDrawerComponent> {
      const fix = TestBed.createComponent(TaskDrawerComponent);
      fix.componentInstance.task = makeTask({ type: 'WINDOWS_DOMAIN_MAINTENANCE', scheduledDate: futureDate(10) });
      fix.componentInstance.userRole = role;
      fix.componentInstance.cycleClosed = false;
      fix.detectChanges();
      return fix;
    }

    it('es true para ADMIN con tarea activa y ciclo abierto', () => {
      const fix = setup('ADMIN');
      fix.componentInstance.task = { ...fix.componentInstance.task, status: 'PENDING' };
      fix.componentInstance.cycleClosed = false;
      fix.detectChanges();
      expect(fix.componentInstance.canMarkNotDone).toBeTrue();
    });

    it('es true para TL con tarea activa y ciclo abierto', () => {
      const fix = setup('TL');
      fix.componentInstance.task = { ...fix.componentInstance.task, status: 'IN_PROGRESS' };
      fix.componentInstance.cycleClosed = false;
      fix.detectChanges();
      expect(fix.componentInstance.canMarkNotDone).toBeTrue();
    });

    it('es false para TECHNICIAN', () => {
      const fix = setup('TECHNICIAN');
      fix.componentInstance.cycleClosed = false;
      fix.detectChanges();
      expect(fix.componentInstance.canMarkNotDone).toBeFalse();
    });

    it('es false cuando el ciclo está cerrado', () => {
      const fix = setup('ADMIN');
      fix.componentInstance.cycleClosed = true;
      fix.detectChanges();
      expect(fix.componentInstance.canMarkNotDone).toBeFalse();
    });

    it('es false cuando la tarea está DONE', () => {
      const fix = setup('ADMIN');
      fix.componentInstance.task = { ...fix.componentInstance.task, status: 'DONE' };
      fix.detectChanges();
      expect(fix.componentInstance.canMarkNotDone).toBeFalse();
    });

    it('no renderiza el botón "Eliminar tarea" para ningún rol', () => {
      for (const role of ['ADMIN', 'TL', 'TECHNICIAN'] as const) {
        const fix = setup(role);
        fix.detectChanges();
        const btn = fix.nativeElement.querySelector('[data-testid="btn-delete"]');
        expect(btn).toBeNull(`rol ${role} no debería ver btn-delete`);
      }
    });
  });

  it('mientras relee InfraDoc: botón con aviso, resto del pie deshabilitado y formulario inerte', () => {
    component.task = makeTask({ type: 'QNAP_MAINTENANCE' });
    component.userRole = 'TECHNICIAN';
    component.taskConfig = { ...mockTaskConfig, taskType: 'QNAP_MAINTENANCE' };
    component.refreshingDoc = true;
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const complete = el.querySelector<HTMLButtonElement>('[data-testid="btn-complete"]')!;
    expect(complete.textContent).toContain('Revisando InfraDoc…');
    expect(Array.from(el.querySelectorAll('.d-forms')).map(f => f.hasAttribute('inert'))).toEqual([true]);
    expect(complete.disabled || complete.hasAttribute('ng-reflect-disabled')).toBe(true);

    component.refreshingDoc = false;
    fixture.detectChanges();
    expect(el.querySelector('.d-forms')!.hasAttribute('inert')).toBe(false);
    expect(complete.textContent).toContain('Completar mantenimiento');
  });
});
