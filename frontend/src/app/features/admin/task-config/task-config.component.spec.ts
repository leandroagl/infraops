import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { of, throwError } from 'rxjs';
import { TaskConfigComponent } from './task-config.component';
import { TaskConfigService } from '../../../core/services/task-config.service';
import { TaskTypeConfigDto } from '../../../core/models/task.models';
import { TaskEditDialogComponent } from './task-edit-dialog/task-edit-dialog.component';

function makeConfig(overrides: Partial<TaskTypeConfigDto> = {}): TaskTypeConfigDto {
  return {
    taskType: 'SERVER_HOST_MAINTENANCE',
    defaultTimeMinutes: 90,
    odooTagIds: [3],
    odooTagNames: ['Urgente'],
    ticketDescription: null,
    timesheetDescription: null,
    ondraOwnedHosts: [],
    updatedAt: '2026-09-01T00:00:00Z',
    ...overrides,
  };
}

describe('TaskConfigComponent', () => {
  let component: TaskConfigComponent;
  let fixture: ComponentFixture<TaskConfigComponent>;
  let svc: jasmine.SpyObj<TaskConfigService>;
  let dialog: jasmine.SpyObj<MatDialog>;

  beforeEach(async () => {
    svc = jasmine.createSpyObj('TaskConfigService', ['getAll']);
    svc.getAll.and.returnValue(of([makeConfig()]));
    dialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      declarations: [TaskConfigComponent],
      imports: [NoopAnimationsModule, MatIconModule, MatButtonModule, MatDialogModule],
      providers: [
        { provide: TaskConfigService, useValue: svc },
        { provide: MatDialog, useValue: dialog },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(TaskConfigComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('no incluye las reglas de desvío', () => {
    expect(fixture.nativeElement.querySelector('app-deviation-rules')).toBeNull();
  });

  it('carga la config al iniciar', () => {
    expect(svc.getAll).toHaveBeenCalled();
    expect(component.loading).toBe(false);
    expect(component.configs.length).toBe(1);
  });

  it('loading termina en false aunque getAll falle', () => {
    svc.getAll.and.returnValue(throwError(() => new Error('fail')));
    const f = TestBed.createComponent(TaskConfigComponent);
    f.detectChanges();
    expect(f.componentInstance.loading).toBe(false);
  });

  it('openEdit abre el dialog con la config de la fila', () => {
    const config = makeConfig();
    dialog.open.and.returnValue({ afterClosed: () => of(null) } as any);

    component.openEdit(config);

    expect(dialog.open).toHaveBeenCalledWith(TaskEditDialogComponent, {
      data: { config }, panelClass: 'dlg-lg', maxWidth: '92vw',
    });
  });

  it('actualiza la config local cuando el dialog devuelve un resultado', () => {
    const original = makeConfig({ defaultTimeMinutes: 90 });
    component.configs = [original];
    const updated = { ...original, defaultTimeMinutes: 60 };
    dialog.open.and.returnValue({ afterClosed: () => of(updated) } as any);

    component.openEdit(original);

    expect(component.configs[0].defaultTimeMinutes).toBe(60);
  });

  it('no modifica la config local cuando el dialog se cierra sin guardar', () => {
    const original = makeConfig();
    component.configs = [original];
    dialog.open.and.returnValue({ afterClosed: () => of(null) } as any);

    component.openEdit(original);

    expect(component.configs[0]).toEqual(original);
  });

  it('solo actualiza la fila correspondiente cuando hay más de una config', () => {
    const a = makeConfig({ taskType: 'SERVER_HOST_MAINTENANCE', defaultTimeMinutes: 90 });
    const b = makeConfig({ taskType: 'QNAP_MAINTENANCE', defaultTimeMinutes: 45 });
    component.configs = [a, b];
    const updatedA = { ...a, defaultTimeMinutes: 120 };
    dialog.open.and.returnValue({ afterClosed: () => of(updatedA) } as any);

    component.openEdit(a);

    expect(component.configs[0].defaultTimeMinutes).toBe(120);
    expect(component.configs[1]).toEqual(b);
  });

  it('formatMinutes muestra "— sin configurar" cuando minutes es null', () => {
    expect(component.formatMinutes(null)).toBe('— sin configurar');
  });

  it('formatMinutes formatea 90 minutos como 1:30 h', () => {
    expect(component.formatMinutes(90)).toBe('1:30 h');
  });

  it('formatMinutes formatea 0 minutos como 0:00 h', () => {
    expect(component.formatMinutes(0)).toBe('0:00 h');
  });

  describe('cards por tipo', () => {
    function render(configs: TaskTypeConfigDto[]): HTMLElement {
      component.configs = configs;
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('muestra una card por tipo de tarea, sin tabla', () => {
      const el = render([
        makeConfig({ taskType: 'SERVER_HOST_MAINTENANCE' }),
        makeConfig({ taskType: 'QNAP_MAINTENANCE' }),
      ]);
      expect(el.querySelectorAll('.tc-card').length).toBe(2);
      expect(el.querySelector('mat-table')).toBeNull();
    });

    it('el punto del header toma el color del tipo', () => {
      const el = render([makeConfig({ taskType: 'QNAP_MAINTENANCE' })]);
      const dot = el.querySelector('.tc-card .dr-dot') as HTMLElement;
      expect(dot.style.background).toContain('--nas');
    });

    it('marca la card como incompleta cuando no tiene tiempo predefinido', () => {
      const el = render([
        makeConfig({ taskType: 'SERVER_HOST_MAINTENANCE', defaultTimeMinutes: 90 }),
        makeConfig({ taskType: 'SITE_VISIT', defaultTimeMinutes: null }),
      ]);
      const cards = el.querySelectorAll('.tc-card');
      expect(cards[0].classList.contains('tc-card--incomplete')).toBe(false);
      expect(cards[1].classList.contains('tc-card--incomplete')).toBe(true);
      expect(cards[1].querySelector('.tc-badge--warn')?.textContent).toContain('sin configurar');
    });

    it('muestra Hosts ONDRA solo en la card de VMware / BMC', () => {
      const el = render([
        makeConfig({ taskType: 'SERVER_HOST_MAINTENANCE', ondraOwnedHosts: ['esx1', 'esx2'] }),
        makeConfig({ taskType: 'QNAP_MAINTENANCE' }),
      ]);
      const cards = el.querySelectorAll('.tc-card');
      expect(cards[0].querySelector('.tc-hosts')?.textContent).toContain('2 hosts');
      expect(cards[1].querySelector('.tc-hosts')).toBeNull();
    });

    it('marca "propio" solo cuando el texto difiere del default', () => {
      const el = render([makeConfig({
        ticketDescription: 'Texto a medida',
        defaultTicketDescription: 'Texto default',
        timesheetDescription: 'Igual al default',
        defaultTimesheetDescription: 'Igual al default',
      })]);
      const custom = Array.from(el.querySelectorAll('.tc-txt--custom')).map(e => e.textContent?.trim());
      expect(custom).toEqual(['ticket propio']);
    });

    it('el botón de editar abre el dialog de esa config', () => {
      const config = makeConfig();
      dialog.open.and.returnValue({ afterClosed: () => of(null) } as any);
      const el = render([config]);
      (el.querySelector('.tc-card button') as HTMLButtonElement).click();
      expect(dialog.open).toHaveBeenCalledWith(TaskEditDialogComponent, jasmine.objectContaining({ data: { config } }));
    });
  });

  it('summary cuenta tipos, con tiempo, con tags y sin configurar', () => {
    component.configs = [
      makeConfig({ taskType: 'SERVER_HOST_MAINTENANCE', defaultTimeMinutes: 90, odooTagNames: ['A'] }),
      makeConfig({ taskType: 'QNAP_MAINTENANCE', defaultTimeMinutes: 45, odooTagNames: [] }),
      makeConfig({ taskType: 'SITE_VISIT', defaultTimeMinutes: null, odooTagNames: [] }),
    ];
    expect(component.summary).toEqual({ total: 3, withTime: 2, withTags: 1, unconfigured: 1 });
  });

  it('taskTypeLabels mapea SERVER_HOST_MAINTENANCE a un label legible', () => {
    expect(component.taskTypeLabels['SERVER_HOST_MAINTENANCE']).toBe('Hosts VMware / BMC');
  });
});
