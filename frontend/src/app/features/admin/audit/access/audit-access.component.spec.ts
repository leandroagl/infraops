import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { of, throwError } from 'rxjs';

import { AuditAccessComponent } from './audit-access.component';
import { AuditLogsService } from '../../../../core/services/audit-logs.service';
import { UsersService } from '../../../../core/services/users.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { AuditListResult } from '../../../../core/models/audit.models';

const listResult: AuditListResult = {
  items: [
    {
      id: 'a1',
      createdAt: '2026-12-16T12:00:00.000Z',
      action: 'LOGIN_FAILED',
      result: 'UNAUTHORIZED',
      email: 'lea@ondra.com',
      userId: 'u1',
      userName: 'Lea',
      ip: '10.0.0.5',
      detail: null,
    },
  ],
  total: 120,
  summary: { total: 120, loginsOk: 80, loginsFailed: 30, activeUsers: 9 },
};

describe('AuditAccessComponent', () => {
  let fixture: ComponentFixture<AuditAccessComponent>;
  let component: AuditAccessComponent;
  let audit: jasmine.SpyObj<AuditLogsService>;
  let users: jasmine.SpyObj<UsersService>;
  let toast: jasmine.SpyObj<ToastService>;
  let dialog: MatDialog;

  const el = (sel: string): HTMLElement | null => fixture.nativeElement.querySelector(sel);

  beforeEach(async () => {
    audit = jasmine.createSpyObj('AuditLogsService', ['list', 'suspiciousIps', 'exportCsv', 'purge']);
    users = jasmine.createSpyObj('UsersService', ['getAll']);
    toast = jasmine.createSpyObj('ToastService', ['ok', 'error', 'info', 'warn']);
    audit.list.and.returnValue(of(listResult));
    audit.suspiciousIps.and.returnValue(of([]));
    users.getAll.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      declarations: [AuditAccessComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatButtonModule, MatNativeDateModule, MatDatepickerModule,
        MatDialogModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule,
        MatSelectModule, MatTooltipModule,
      ],
      providers: [
        { provide: AuditLogsService, useValue: audit },
        { provide: UsersService, useValue: users },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();

    dialog = TestBed.inject(MatDialog);
    fixture = TestBed.createComponent(AuditAccessComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('al iniciar carga la página 1, las IPs sospechosas y los usuarios del filtro', () => {
    expect(audit.list).toHaveBeenCalledWith({}, 1, 50);
    expect(audit.suspiciousIps).toHaveBeenCalled();
    expect(users.getAll).toHaveBeenCalled();
  });

  it('muestra el resumen con los 4 KPIs', () => {
    const text = el('.au-summary')!.textContent!;
    expect(text).toContain('120');
    expect(text).toContain('80');
    expect(text).toContain('30');
    expect(text).toContain('9');
  });

  it('renderiza una fila por evento con etiqueta en español e IP', () => {
    const rows = fixture.nativeElement.querySelectorAll('.au-row');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('Login fallido');
    expect(rows[0].textContent).toContain('10.0.0.5');
    expect(rows[0].textContent).toContain('Lea');
  });

  it('la card de IPs sospechosas solo aparece si hay', () => {
    expect(el('.au-suspicious')).toBeNull();

    audit.suspiciousIps.and.returnValue(of([{ ip: '1.2.3.4', attempts: 5, last: '2026-12-16T12:00:00.000Z' }]));
    component.loadSuspicious();
    fixture.detectChanges();

    expect(el('.au-suspicious')!.textContent).toContain('1.2.3.4');
  });

  it('cambiar un filtro vuelve a la página 1 con el filtro', () => {
    component.page = 3;
    component.filters.action = 'LOGIN';

    component.applyFilters();

    expect(audit.list).toHaveBeenCalledWith({ action: 'LOGIN' }, 1, 50);
    expect(component.page).toBe(1);
  });

  it('el rango de fechas se manda como YYYY-MM-DD local', () => {
    component.fromDate = new Date(2026, 11, 1);
    component.toDate = new Date(2026, 11, 16);

    component.applyFilters();

    expect(audit.list).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-16' }, 1, 50);
  });

  it('paginado: siguiente pide la página 2; anterior deshabilitado en la 1', () => {
    expect(component.canPrev).toBeFalse();
    expect(component.canNext).toBeTrue(); // 120 > 50

    component.nextPage();

    expect(audit.list).toHaveBeenCalledWith({}, 2, 50);
  });

  it('exportar descarga el CSV', () => {
    audit.exportCsv.and.returnValue(of(new Blob(['fecha'])));
    const click = jasmine.createSpy('click');
    spyOn(document, 'createElement').and.callFake(((tag: string) =>
      tag === 'a' ? ({ click, set href(_v: string) {}, set download(_v: string) {} } as unknown as HTMLElement) : document.createElement(tag)) as typeof document.createElement);
    spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
    spyOn(URL, 'revokeObjectURL');

    component.exportCsv();

    expect(audit.exportCsv).toHaveBeenCalledWith({});
    expect(click).toHaveBeenCalled();
  });

  it('purgar pide confirmación crit, purga, avisa y recarga', () => {
    spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
    audit.purge.and.returnValue(of({ deleted: 42 }));
    audit.list.calls.reset();
    component.purgeMonths = 6;

    component.purge();

    const data = (dialog.open as jasmine.Spy).calls.mostRecent().args[1].data;
    expect(data.intent).toBe('crit');
    expect(audit.purge).toHaveBeenCalledWith(jasmine.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(toast.ok).toHaveBeenCalledWith('42 registros eliminados');
    expect(audit.list).toHaveBeenCalled();
  });

  it('purgar cancelado no borra', () => {
    spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(false) } as any);

    component.purge();

    expect(audit.purge).not.toHaveBeenCalled();
  });

  it('error al cargar muestra toast con el mensaje del backend', () => {
    audit.list.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));

    component.load();

    expect(toast.error).toHaveBeenCalledWith('boom');
  });
});
