import { ComponentFixture, discardPeriodicTasks, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { of, Subject, throwError } from 'rxjs';
import { CycleGenerationComponent } from './cycle-generation.component';
import { SchedulesService } from '../../../core/services/schedules.service';
import { ClientSchedule, GenerationStatus, MonthlyPreview } from '../../../core/models/schedule.models';
import { ToastService } from '../toast/toast.service';

const now = new Date();
const basePreview: MonthlyPreview = {
  year: now.getFullYear(),
  month: now.getMonth() + 1,
  group: 'BIMONTHLY_EVEN',
  clients: [
    { clientId: 'c-1', clientName: 'ACME', technicianId: 't-1', technicianName: 'Enzo' },
    { clientId: 'c-2', clientName: 'Atalaya', technicianId: 't-2', technicianName: 'Valen' },
  ],
  clientsWithoutTechnician: 0,
  wasGenerated: false,
  taskStats: null,
  taskTypesWithoutTags: [],
};

function status(over: Partial<GenerationStatus> = {}): GenerationStatus {
  return {
    year: now.getFullYear(), month: now.getMonth() + 1, running: false, total: 14, processed: 14, tasksCreated: 10,
    alreadyExisting: 0, notApplicable: 4, issues: [], error: null, finishedAt: '2026-12-01T12:00:00Z', ...over,
  };
}

function schedule(over: Partial<ClientSchedule>): ClientSchedule {
  return {
    id: 's', clientId: 'c-1', client: { id: 'c-1', name: 'ACME' },
    scheduleGroup: 'BIMONTHLY_EVEN', technicianId: 't-1', technician: null, isActive: true,
    ...over,
  };
}

@Component({ selector: 'app-cycle-dev-tools', template: '', standalone: false })
class CycleDevToolsStubComponent {
  @Input() disabled = false;
  @Output() changed = new EventEmitter<void>();
}

describe('CycleGenerationComponent', () => {
  let fixture: ComponentFixture<CycleGenerationComponent>;
  let comp: CycleGenerationComponent;
  let svc: jasmine.SpyObj<SchedulesService>;
  let toast: jasmine.SpyObj<ToastService>;
  let scheduleUpdated$: Subject<ClientSchedule>;
  const el = (): HTMLElement => fixture.nativeElement;

  async function setup(
    preview: MonthlyPreview, inputs: Partial<CycleGenerationComponent> = {}, initialStatus: GenerationStatus | null = null,
  ): Promise<void> {
    svc = jasmine.createSpyObj('SchedulesService', ['getMonthlyPreview', 'startGeneration', 'getGenerationStatus', 'getVeeamGaps']);
    svc.getGenerationStatus.and.returnValue(of(initialStatus));
    svc.getVeeamGaps.and.returnValue(of({ clients: [], unreadable: 0 }));
    svc.getMonthlyPreview.and.returnValue(of(preview));
    scheduleUpdated$ = new Subject<ClientSchedule>();
    (svc as unknown as { scheduleUpdated$: Subject<ClientSchedule> }).scheduleUpdated$ = scheduleUpdated$;
    toast = jasmine.createSpyObj('ToastService', ['ok', 'warn', 'error']);

    await TestBed.configureTestingModule({
      declarations: [CycleGenerationComponent, CycleDevToolsStubComponent],
      imports: [NoopAnimationsModule, RouterTestingModule, MatButtonModule, MatProgressSpinnerModule],
      providers: [
        { provide: SchedulesService, useValue: svc },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CycleGenerationComponent);
    comp = fixture.componentInstance;
    Object.assign(comp, inputs);
    fixture.detectChanges();
  }

  it('pide el preview del mes en curso', async () => {
    await setup(basePreview);
    expect(svc.getMonthlyPreview).toHaveBeenCalledWith(now.getFullYear(), now.getMonth() + 1);
  });

  it('muestra mes, grupo y estado "sin generar"', async () => {
    await setup(basePreview);
    const text = el().textContent ?? '';
    expect(text).toContain(comp.monthName);
    expect(text).toContain('Grupo A · Par');
    expect(text).toContain('sin generar');
    expect(text).toContain('2 clientes');
  });

  it('habilita Generar cuando no hay bloqueos', async () => {
    await setup(basePreview);
    expect(comp.canGenerate).toBe(true);
    expect(el().querySelector<HTMLButtonElement>('.cg-generate')!.disabled).toBe(false);
  });

  it('bloquea con clientes sin técnico', async () => {
    await setup({ ...basePreview, clientsWithoutTechnician: 1 });
    expect(comp.canGenerate).toBe(false);
    expect(el().querySelector('.cg-check--warn')?.textContent).toContain('1 sin técnico');
  });

  it('bloquea con tipos de tarea sin tags de Odoo y los nombra', async () => {
    await setup({ ...basePreview, taskTypesWithoutTags: ['QNAP_MAINTENANCE'] });
    expect(comp.canGenerate).toBe(false);
    expect(comp.taskTypesWithoutTagsLabels.length).toBe(1);
    expect(el().textContent).toContain('sin tag Odoo');
  });

  it('bloquea si el grupo del mes no tiene clientes', async () => {
    await setup({ ...basePreview, clients: [] });
    expect(comp.canGenerate).toBe(false);
  });

  it('link a Tipos de tarea solo si canConfigure', async () => {
    await setup({ ...basePreview, taskTypesWithoutTags: ['QNAP_MAINTENANCE'] }, { canConfigure: true });
    const link = el().querySelector<HTMLAnchorElement>('.cg-config-link');
    expect(link?.getAttribute('href')).toBe('/admin/mantenimientos?tab=tipos');
  });

  it('sin canConfigure no hay link a Admin', async () => {
    await setup({ ...basePreview, taskTypesWithoutTags: ['QNAP_MAINTENANCE'] });
    expect(el().querySelector('.cg-config-link')).toBeNull();
  });

  it('ya generado: muestra resumen y ofrece completar el ciclo', async () => {
    await setup({ ...basePreview, wasGenerated: true, taskStats: { total: 34, done: 12, notDone: 0, clientsWithTasks: 17 } });
    expect(el().querySelector('.cg-generate')?.textContent).toContain('Completar ciclo');
    expect(comp.canGenerate).toBe(true);
    expect(el().textContent).toContain('34 tareas');
    expect(el().textContent).toContain('12 realizadas');
  });

  it('variante banner: no se muestra si el mes ya está generado', async () => {
    await setup({ ...basePreview, wasGenerated: true }, { variant: 'banner' });
    expect(el().querySelector('.cg')).toBeNull();
  });

  it('variante banner: se muestra si el mes no está generado', async () => {
    await setup(basePreview, { variant: 'banner' });
    expect(el().querySelector('.cg--banner')).not.toBeNull();
  });

  describe('generación en segundo plano', () => {
    const POLL = 2000;

    it('muestra el avance, y al terminar avisa, emite y recarga el preview', fakeAsync(() => {
      void setup(basePreview); tick();
      svc.startGeneration.and.returnValue(of(status({ running: true, total: 0, processed: 0 })));
      let emitted = 0;
      comp.generated.subscribe(() => emitted++);

      comp.generate();
      fixture.detectChanges();
      expect(svc.startGeneration).toHaveBeenCalledWith(now.getFullYear(), now.getMonth() + 1);
      expect(comp.generating).toBe(true);
      expect(el().textContent).toContain('Cerrando');

      svc.getGenerationStatus.and.returnValue(of(status({ running: true, processed: 5 })));
      tick(POLL);
      fixture.detectChanges();
      expect(el().textContent).toContain('5 de 14');
      expect(emitted).toBe(0);

      svc.getGenerationStatus.and.returnValue(of(status()));
      tick(POLL);
      fixture.detectChanges();
      expect(comp.generating).toBe(false);
      expect(toast.ok).toHaveBeenCalled();
      expect(emitted).toBe(1);
      expect(svc.getMonthlyPreview).toHaveBeenCalledTimes(2);

      const calls = svc.getGenerationStatus.calls.count();
      tick(POLL * 3);
      expect(svc.getGenerationStatus.calls.count()).toBe(calls);
    }));

    it('un corte de red en la consulta no detiene el seguimiento', fakeAsync(() => {
      void setup(basePreview); tick();
      svc.startGeneration.and.returnValue(of(status({ running: true, processed: 1 })));
      comp.generate();

      svc.getGenerationStatus.and.returnValue(throwError(() => new Error('red')));
      tick(POLL);
      expect(comp.generating).toBe(true);

      svc.getGenerationStatus.and.returnValue(of(status()));
      tick(POLL);
      expect(comp.generating).toBe(false);
    }));

    it('si el backend se reinició, avisa que se puede completar', fakeAsync(() => {
      void setup(basePreview); tick();
      svc.startGeneration.and.returnValue(of(status({ running: true })));
      comp.generate();
      svc.getGenerationStatus.and.returnValue(of(null));
      tick(POLL);
      expect(comp.generating).toBe(false);
      expect(toast.error).toHaveBeenCalled();
    }));

    it('al entrar con una generación en curso, la retoma', fakeAsync(() => {
      void setup({ ...basePreview, wasGenerated: true }, { variant: 'banner' }, status({ running: true, processed: 3 })); tick();
      expect(el().textContent).toContain('3 de 14');
      discardPeriodicTasks();
      fixture.destroy();
    }));

    it('con problemas: avisa y los lista por cliente y tipo', fakeAsync(() => {
      void setup(basePreview); tick();
      svc.startGeneration.and.returnValue(of(status({
        issues: [
          { clientId: 'c-1', clientName: 'ACME', taskType: 'UPS_CONTROL', error: 'InfraDoc caído' },
          { clientId: 'c-2', clientName: 'Atalaya', taskType: null, error: 'Sin técnico asignado' },
        ],
      })));
      comp.generate();
      fixture.detectChanges();

      expect(toast.warn).toHaveBeenCalled();
      const issues = Array.from(el().querySelectorAll('.cg-issue')).map(n => n.textContent);
      expect(issues.length).toBe(2);
      expect(issues[0]).toContain('ACME');
      expect(issues[0]).toContain('InfraDoc caído');
      expect(issues[1]).toContain('Sin técnico asignado');
    }));

    it('si no arranca: toast con el mensaje del backend', async () => {
      await setup(basePreview);
      svc.startGeneration.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
      comp.generate();
      expect(toast.error).toHaveBeenCalledWith('boom');
      expect(comp.generating).toBe(false);
    });
  });

  it('avisa qué clientes del mes tienen NAS y no tienen Veeam cargado', async () => {
    await setup(basePreview);
    comp.veeamGaps = { clients: [{ clientId: 'c-2', clientName: 'Atalaya' }], unreadable: 0 };
    fixture.detectChanges();
    expect(svc.getVeeamGaps).toHaveBeenCalledWith(now.getMonth() + 1);
    expect(el().querySelector('.cg-veeam')?.textContent).toContain('Atalaya');
    expect(comp.canGenerate).toBe(true);
  });

  it('herramientas de desarrollo: al cambiar el ciclo olvida el resultado anterior, recarga y avisa', async () => {
    await setup({ ...basePreview, wasGenerated: true }, { canConfigure: true }, status());
    let emitted = 0;
    comp.cycleReset.subscribe(() => emitted++);
    fixture.debugElement.query(By.directive(CycleDevToolsStubComponent)).componentInstance.changed.emit();
    expect(comp.status).toBeNull();
    expect(svc.getMonthlyPreview).toHaveBeenCalledTimes(2);
    expect(emitted).toBe(1);
  });

  it('el banner de /tasks no lleva herramientas de desarrollo', async () => {
    await setup(basePreview, { variant: 'banner', canConfigure: true });
    expect(fixture.debugElement.query(By.directive(CycleDevToolsStubComponent))).toBeNull();
  });

  it('refleja cambios de técnico guardados en la planificación sin recargar', async () => {
    await setup(basePreview);
    scheduleUpdated$.next(schedule({ clientId: 'c-2', client: { id: 'c-2', name: 'Atalaya' }, technicianId: null }));
    expect(comp.preview!.clientsWithoutTechnician).toBe(1);
    expect(svc.getMonthlyPreview).toHaveBeenCalledTimes(1);
  });

  it('cliente que sale del grupo del mes deja de contar', async () => {
    await setup(basePreview);
    scheduleUpdated$.next(schedule({ clientId: 'c-2', scheduleGroup: 'BIMONTHLY_ODD' }));
    expect(comp.preview!.clients.map((c: { clientId: string }) => c.clientId)).toEqual(['c-1']);
  });
});
