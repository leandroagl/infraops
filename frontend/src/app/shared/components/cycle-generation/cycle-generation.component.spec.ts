import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { of, Subject, throwError } from 'rxjs';
import { CycleGenerationComponent } from './cycle-generation.component';
import { SchedulesService } from '../../../core/services/schedules.service';
import { ClientSchedule, GenerationResult, MonthlyPreview } from '../../../core/models/schedule.models';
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

function schedule(over: Partial<ClientSchedule>): ClientSchedule {
  return {
    id: 's', clientId: 'c-1', client: { id: 'c-1', name: 'ACME' },
    scheduleGroup: 'BIMONTHLY_EVEN', technicianId: 't-1', technician: null, isActive: true,
    ...over,
  };
}

describe('CycleGenerationComponent', () => {
  let fixture: ComponentFixture<CycleGenerationComponent>;
  let comp: CycleGenerationComponent;
  let svc: jasmine.SpyObj<SchedulesService>;
  let toast: jasmine.SpyObj<ToastService>;
  let scheduleUpdated$: Subject<ClientSchedule>;
  const el = (): HTMLElement => fixture.nativeElement;

  async function setup(preview: MonthlyPreview, inputs: Partial<CycleGenerationComponent> = {}): Promise<void> {
    svc = jasmine.createSpyObj('SchedulesService', ['getMonthlyPreview', 'generateMonth']);
    svc.getMonthlyPreview.and.returnValue(of(preview));
    scheduleUpdated$ = new Subject<ClientSchedule>();
    (svc as unknown as { scheduleUpdated$: Subject<ClientSchedule> }).scheduleUpdated$ = scheduleUpdated$;
    toast = jasmine.createSpyObj('ToastService', ['ok', 'error']);

    await TestBed.configureTestingModule({
      declarations: [CycleGenerationComponent],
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

  it('ya generado: muestra resumen y oculta el botón', async () => {
    await setup({ ...basePreview, wasGenerated: true, taskStats: { total: 34, done: 12, notDone: 0, clientsWithTasks: 17 } });
    expect(el().querySelector('.cg-generate')).toBeNull();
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

  it('generar: llama al backend, avisa, emite el resultado y recarga el preview', async () => {
    await setup(basePreview);
    const result: GenerationResult = { tasksCreated: 20, tasksSkipped: 2, errors: [] };
    svc.generateMonth.and.returnValue(of(result));
    let emitted: GenerationResult | undefined;
    comp.generated.subscribe((r: GenerationResult) => (emitted = r));

    comp.generate();

    expect(svc.generateMonth).toHaveBeenCalledWith(now.getFullYear(), now.getMonth() + 1);
    expect(toast.ok).toHaveBeenCalled();
    expect(emitted).toEqual(result);
    expect(svc.getMonthlyPreview).toHaveBeenCalledTimes(2);
  });

  it('generar con error: toast con el mensaje del backend', async () => {
    await setup(basePreview);
    svc.generateMonth.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
    comp.generate();
    expect(toast.error).toHaveBeenCalledWith('boom');
    expect(comp.generating).toBe(false);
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
