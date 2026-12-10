import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { MAT_SNACK_BAR_DATA, MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { ToastComponent, ToastData } from './toast.component';
import { ToastService } from './toast.service';

describe('ToastComponent', () => {
  let fixture: ComponentFixture<ToastComponent>;
  let ref: { dismiss: jasmine.Spy };
  const el = () => fixture.nativeElement as HTMLElement;

  function setup(data: ToastData): void {
    ref = { dismiss: jasmine.createSpy('dismiss') };
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule, MatButtonModule],
      declarations: [ToastComponent],
      providers: [
        { provide: MAT_SNACK_BAR_DATA, useValue: data },
        { provide: MatSnackBarRef, useValue: ref },
      ],
    });
    fixture = TestBed.createComponent(ToastComponent);
    fixture.detectChanges();
  }

  it('muestra el mensaje con el color de la intención', () => {
    setup({ intent: 'error', message: 'No se pudo abrir el ticket' });
    expect(el().querySelector('.toast')?.classList).toContain('toast--error');
    expect(el().textContent).toContain('No se pudo abrir el ticket');
    expect(el().querySelector('.toast__icon svg')).not.toBeNull();
  });

  it('sin link no renderiza ancla', () => {
    setup({ intent: 'ok', message: 'Guardado' });
    expect(el().querySelector('a')).toBeNull();
  });

  it('con link renderiza un ancla que abre en otra pestaña', () => {
    setup({ intent: 'ok', message: 'Ticket creado', link: { label: '#07866', url: 'https://odoo/x' } });
    const a = el().querySelector('a.toast__link') as HTMLAnchorElement;
    expect(a.textContent).toContain('#07866');
    expect(a.getAttribute('href')).toBe('https://odoo/x');
    expect(a.target).toBe('_blank');
    expect(a.rel).toContain('noopener');
  });

  it('la ✕ cierra el toast', () => {
    setup({ intent: 'info', message: 'x' });
    (el().querySelector('button.toast__close') as HTMLButtonElement).click();
    expect(ref.dismiss).toHaveBeenCalled();
  });
});

describe('ToastService', () => {
  let snackBar: { openFromComponent: jasmine.Spy };
  let service: ToastService;

  beforeEach(() => {
    snackBar = { openFromComponent: jasmine.createSpy('openFromComponent') };
    TestBed.configureTestingModule({ providers: [{ provide: MatSnackBar, useValue: snackBar }] });
    service = TestBed.inject(ToastService);
  });

  const config = () => snackBar.openFromComponent.calls.mostRecent().args[1];

  it('ok: 4 s, abajo a la derecha, panel toast', () => {
    service.ok('Guardado');
    expect(snackBar.openFromComponent).toHaveBeenCalledWith(ToastComponent, jasmine.anything());
    expect(config()).toEqual(jasmine.objectContaining({
      data: { intent: 'ok', message: 'Guardado', link: undefined },
      duration: 4000,
      horizontalPosition: 'end',
      verticalPosition: 'bottom',
      panelClass: 'toast-panel',
      politeness: 'polite',
    }));
  });

  it('ok con link dura 8 s', () => {
    service.ok('Ticket creado', { label: '#1', url: 'u' });
    expect(config().duration).toBe(8000);
    expect(config().data.link).toEqual({ label: '#1', url: 'u' });
  });

  it('error y warn duran 7 s; error se anuncia como assertive', () => {
    service.error('Falló');
    expect(config()).toEqual(jasmine.objectContaining({ duration: 7000, politeness: 'assertive' }));
    expect(config().data.intent).toBe('error');
    service.warn('Ojo');
    expect(config().duration).toBe(7000);
    expect(config().data.intent).toBe('warn');
  });

  it('info dura 4 s', () => {
    service.info('Sin cambios');
    expect(config().duration).toBe(4000);
    expect(config().data.intent).toBe('info');
  });
});
