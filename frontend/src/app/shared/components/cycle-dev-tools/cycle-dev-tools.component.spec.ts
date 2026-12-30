import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { SchedulesService } from '../../../core/services/schedules.service';
import { ToastService } from '../toast/toast.service';
import { CycleDevToolsComponent } from './cycle-dev-tools.component';

describe('CycleDevToolsComponent', () => {
  let fixture: ComponentFixture<CycleDevToolsComponent>;
  let comp: CycleDevToolsComponent;
  let svc: jasmine.SpyObj<SchedulesService>;
  let toast: jasmine.SpyObj<ToastService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  const buttons = (): HTMLButtonElement[] => Array.from(fixture.nativeElement.querySelectorAll('button'));

  function setup(opts: { devBuild?: boolean; available?: boolean; confirmed?: boolean } = {}): void {
    svc = jasmine.createSpyObj('SchedulesService', ['getDevToolsAvailable', 'devResetCycle', 'devMoveCycleToPreviousMonth']);
    svc.getDevToolsAvailable.and.returnValue(
      opts.available === false ? throwError(() => ({ status: 404 })) : of({ available: true as const }));
    svc.devResetCycle.and.returnValue(of({ tasks: 80 }));
    svc.devMoveCycleToPreviousMonth.and.returnValue(of({ tasks: 80 }));
    toast = jasmine.createSpyObj('ToastService', ['ok', 'error']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(opts.confirmed ?? true) } as ReturnType<MatDialog['open']>);

    TestBed.configureTestingModule({
      declarations: [CycleDevToolsComponent],
      imports: [NoopAnimationsModule, MatButtonModule],
      providers: [
        { provide: SchedulesService, useValue: svc },
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: dialog },
      ],
    });
    fixture = TestBed.createComponent(CycleDevToolsComponent);
    comp = fixture.componentInstance;
    comp.devBuild = opts.devBuild ?? true;
    fixture.detectChanges();
  }

  it('build de producción: no muestra nada ni consulta al backend', () => {
    setup({ devBuild: false });
    expect(svc.getDevToolsAvailable).not.toHaveBeenCalled();
    expect(buttons().length).toBe(0);
  });

  it('backend sin habilitar (404): no muestra nada', () => {
    setup({ available: false });
    expect(buttons().length).toBe(0);
  });

  it('en desarrollo muestra los dos botones', () => {
    setup();
    expect(buttons().map(b => b.textContent?.trim())).toEqual(['Limpiar ciclo', 'Simular cambio de mes']);
  });

  it('deshabilitados mientras se genera', () => {
    setup();
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(buttons().every(b => b.disabled)).toBe(true);
  });

  it('limpiar: confirma, borra y avisa el cambio', () => {
    setup();
    let changed = 0;
    comp.changed.subscribe(() => changed++);
    buttons()[0].click();
    expect(svc.devResetCycle).toHaveBeenCalled();
    expect(toast.ok).toHaveBeenCalled();
    expect(changed).toBe(1);
  });

  it('simular cambio de mes: confirma, mueve y avisa el cambio', () => {
    setup();
    let changed = 0;
    comp.changed.subscribe(() => changed++);
    buttons()[1].click();
    expect(svc.devMoveCycleToPreviousMonth).toHaveBeenCalled();
    expect(toast.ok.calls.mostRecent().args[0]).toContain(`Tocá Generar ${comp.monthName} para cerrarlas`);
    expect(changed).toBe(1);
  });

  it('sin confirmar no hace nada', () => {
    setup({ confirmed: false });
    buttons().forEach(b => b.click());
    expect(svc.devResetCycle).not.toHaveBeenCalled();
    expect(svc.devMoveCycleToPreviousMonth).not.toHaveBeenCalled();
  });

  it('si falla: muestra el mensaje del backend y no emite', () => {
    setup();
    let changed = 0;
    comp.changed.subscribe(() => changed++);
    svc.devResetCycle.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
    buttons()[0].click();
    expect(toast.error).toHaveBeenCalledWith('boom');
    expect(changed).toBe(0);
    expect(comp.busy).toBe(false);
  });
});
