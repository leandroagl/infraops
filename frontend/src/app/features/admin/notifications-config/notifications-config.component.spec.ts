import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { of, throwError } from 'rxjs';
import { NotificationsConfigComponent } from './notifications-config.component';
import { IntegrationConfigService } from '../../../core/services/integration-config.service';
import { NotificationsService } from '../../../core/services/notifications.service';
import { ExpirationType, ExpirationTypeConfigEntry, ExpirationTypeConfigRow } from '../../../core/models/notification.models';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { NotificationsTypeEditDialogComponent } from './type-edit-dialog/notifications-type-edit-dialog.component';

const MOCK_TEAMS = [{ id: 9, name: 'Vencimientos' }, { id: 7, name: 'Mantenimientos' }];

const DOMAIN_ENTRY: ExpirationTypeConfigEntry = {
  enabled: true, helpdeskTeamId: 9, daysAhead: 14, tagIds: [3, 4],
  taskName: null, defaultTimeMinutes: 20, ticketDescription: null, timesheetDescription: null,
};

/** Lo que devuelve GET /notifications/config: siempre los 4 tipos, con defaults si no hay fila. */
function mockRows(overrides: Partial<Record<ExpirationType, ExpirationTypeConfigEntry>> = {}): ExpirationTypeConfigRow[] {
  return (['asset_warranty', 'certificate', 'domain', 'software'] as ExpirationType[]).map(type => ({
    type,
    enabled: false, helpdeskTeamId: null, daysAhead: 15, tagIds: [],
    taskName: null, defaultTimeMinutes: null, ticketDescription: null, timesheetDescription: null,
    autoTicketSince: null,
    ...overrides[type],
  }));
}

describe('NotificationsConfigComponent', () => {
  let fixture: ComponentFixture<NotificationsConfigComponent>;
  let comp: NotificationsConfigComponent;
  let svc: jasmine.SpyObj<IntegrationConfigService>;
  let notifSvc: jasmine.SpyObj<NotificationsService>;
  let toast: jasmine.SpyObj<ToastService>;
  let dialog: jasmine.SpyObj<MatDialog>;

  function create(): void {
    fixture = TestBed.createComponent(NotificationsConfigComponent);
    comp = fixture.componentInstance;
    fixture.detectChanges();
  }

  const row = (type: string) => comp.configs.find(c => c.type === type)!;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    svc = jasmine.createSpyObj('IntegrationConfigService', ['getHelpdeskTeams']);
    svc.getHelpdeskTeams.and.returnValue(of(MOCK_TEAMS));
    notifSvc = jasmine.createSpyObj('NotificationsService', ['getTypeConfigs', 'patchTypeConfig']);
    notifSvc.getTypeConfigs.and.returnValue(of(mockRows({ domain: DOMAIN_ENTRY })));
    notifSvc.patchTypeConfig.and.returnValue(of(mockRows()[0]));
    toast = jasmine.createSpyObj('ToastService', ['ok', 'warn', 'error']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      declarations: [NotificationsConfigComponent],
      imports: [
        NoopAnimationsModule, MatIconModule, MatButtonModule, MatDialogModule, MatProgressBarModule,
        MatSlideToggleModule, MatFormFieldModule, MatInputModule, MatSelectModule,
      ],
      providers: [
        { provide: IntegrationConfigService, useValue: svc },
        { provide: NotificationsService, useValue: notifSvc },
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: dialog },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    create();
  });

  describe('carga', () => {
    it('carga las filas desde getTypeConfigs (no desde la config de Odoo)', () => {
      expect(notifSvc.getTypeConfigs).toHaveBeenCalled();
      expect(comp.loading).toBe(false);
      expect(comp.configs.map(c => c.type)).toEqual(['asset_warranty', 'certificate', 'domain', 'software']);
      expect(row('domain').daysAhead).toBe(14);
      expect(row('certificate').enabled).toBe(false);
      expect(row('certificate').daysAhead).toBe(15);
    });

    it('loading termina en false y muestra error si getTypeConfigs falla', () => {
      notifSvc.getTypeConfigs.and.returnValue(throwError(() => new Error('fail')));
      create();
      expect(comp.loading).toBe(false);
      expect(comp.loadError).toBe(true);
      expect(el().querySelector('.cfg-error')).not.toBeNull();
    });

    it('cuenta los tipos activos', () => {
      expect(comp.activeCount).toBe(1);
    });
  });

  describe('render (formato Reglas de Backups/Red)', () => {
    it('ya no muestra el botón Tickets urgentes', () => {
      expect(el().textContent).not.toContain('Tickets urgentes');
    });

    it('usa el layout dr-*: header, banda de ruta y un grupo con una fila por tipo', () => {
      expect(el().querySelector('.dr-title')?.textContent?.trim()).toBe('Reglas de vencimientos');
      expect(el().querySelector('.dr-route')).not.toBeNull();
      expect(el().querySelector('.dr-group-count')?.textContent?.trim()).toBe('1 de 4 activos');
      expect(el().querySelectorAll('.vr-row').length).toBe(4);
      expect(el().querySelector('mat-table')).toBeNull();
    });

    it('marca como apagadas las filas deshabilitadas', () => {
      const rows = el().querySelectorAll('.vr-row');
      expect(rows[2].classList.contains('vr-row--off')).toBe(false);
      expect(rows[1].classList.contains('vr-row--off')).toBe(true);
    });

    it('muestra chips de tags, tiempo y texto propio solo cuando corresponde', () => {
      const domainMeta = el().querySelectorAll('.vr-row')[2].querySelector('.vr-meta')!;
      expect(domainMeta.textContent).toContain('2 tags');
      expect(domainMeta.textContent).toContain('0:20 h');
      expect(domainMeta.querySelector('.vr-badge--custom')).toBeNull();
      const certMeta = el().querySelectorAll('.vr-row')[1].querySelector('.vr-meta')!;
      expect(certMeta.textContent?.trim()).toBe('');
    });
  });

  describe('hasCustomText', () => {
    it('es true si hay nombre o algún texto propio', () => {
      expect(comp.hasCustomText(row('domain'))).toBe(false);
      expect(comp.hasCustomText({ ...row('domain'), taskName: 'X' })).toBe(true);
      expect(comp.hasCustomText({ ...row('domain'), timesheetDescription: 'Y' })).toBe(true);
    });
  });

  describe('edición inline', () => {
    it('toggle apaga el tipo y guarda la entrada completa', () => {
      comp.onToggle(row('domain'), false);
      expect(notifSvc.patchTypeConfig).toHaveBeenCalledWith('domain', { ...DOMAIN_ENTRY, enabled: false });
      expect(row('domain').enabled).toBe(false);
      expect(comp.saved).toBe(true);
    });

    it('no activa un tipo sin equipo: avisa y no guarda', () => {
      comp.onToggle(row('certificate'), true);
      expect(notifSvc.patchTypeConfig).not.toHaveBeenCalled();
      expect(toast.warn).toHaveBeenCalled();
      expect(row('certificate').enabled).toBe(false);
    });

    it('cambia el equipo y guarda', () => {
      comp.onTeamChange(row('domain'), 7);
      expect(notifSvc.patchTypeConfig).toHaveBeenCalledWith('domain', jasmine.objectContaining({ helpdeskTeamId: 7 }));
      expect(row('domain').helpdeskTeamId).toBe(7);
    });

    it('no deja sin equipo un tipo activo', () => {
      comp.onTeamChange(row('domain'), null);
      expect(notifSvc.patchTypeConfig).not.toHaveBeenCalled();
      expect(toast.warn).toHaveBeenCalled();
      expect(row('domain').helpdeskTeamId).toBe(9);
    });

    it('guarda los días de anticipación válidos', () => {
      comp.onDaysChange(row('domain'), '21');
      expect(notifSvc.patchTypeConfig).toHaveBeenCalledWith('domain', jasmine.objectContaining({ daysAhead: 21 }));
      expect(row('domain').daysAhead).toBe(21);
    });

    it('ignora días inválidos o sin cambio', () => {
      comp.onDaysChange(row('domain'), '0');
      comp.onDaysChange(row('domain'), 'abc');
      comp.onDaysChange(row('domain'), '14');
      expect(notifSvc.patchTypeConfig).not.toHaveBeenCalled();
      expect(row('domain').daysAhead).toBe(14);
    });

    it('revierte la fila y muestra error si el guardado falla', () => {
      notifSvc.patchTypeConfig.and.returnValue(throwError(() => ({ error: { message: 'Odoo caído' } })));
      comp.onTeamChange(row('domain'), 7);
      expect(row('domain').helpdeskTeamId).toBe(9);
      expect(toast.error).toHaveBeenCalledWith('Odoo caído');
      expect(comp.saved).toBe(false);
    });

    it('solo actualiza la fila correspondiente', () => {
      const cert = row('certificate');
      comp.onDaysChange(row('domain'), '21');
      expect(row('certificate')).toEqual(cert);
    });
  });

  describe('popup de edición', () => {
    it('openEdit abre el dialog con el tipo y la entrada de la fila', () => {
      dialog.open.and.returnValue({ afterClosed: () => of(null) } as any);
      const r = row('domain');
      comp.openEdit(r);
      expect(dialog.open).toHaveBeenCalledWith(NotificationsTypeEditDialogComponent, {
        data: { type: r.type, entry: r },
        panelClass: 'dlg-lg', maxWidth: '92vw',
      });
    });

    it('actualiza la fila local cuando el dialog devuelve una entrada guardada', () => {
      const updated: ExpirationTypeConfigEntry = { ...DOMAIN_ENTRY, taskName: 'Renovar dominio' };
      dialog.open.and.returnValue({ afterClosed: () => of(updated) } as any);
      comp.openEdit(row('domain'));
      expect(row('domain').taskName).toBe('Renovar dominio');
      expect(comp.saved).toBe(true);
    });

    it('no modifica las filas cuando el dialog se cierra sin guardar', () => {
      const before = [...comp.configs];
      dialog.open.and.returnValue({ afterClosed: () => of(null) } as any);
      comp.openEdit(comp.configs[0]);
      expect(comp.configs).toEqual(before);
    });
  });

  it('formatMinutes formatea 90 minutos como 1:30 h', () => {
    expect(comp.formatMinutes(90)).toBe('1:30 h');
  });
});
