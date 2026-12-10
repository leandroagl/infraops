import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ConfirmDialogComponent, ConfirmDialogData } from './confirm-dialog.component';
import { DialogShellComponent } from '../dialog-shell/dialog-shell.component';

const baseData: ConfirmDialogData = {
  title: 'Eliminar tarea',
  message: '¿Seguro que deseas eliminar esto?',
};

describe('ConfirmDialogComponent', () => {
  let component: ConfirmDialogComponent;
  let fixture: ComponentFixture<ConfirmDialogComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  const setup = async (data: ConfirmDialogData) => {
    await TestBed.configureTestingModule({
      declarations: [ConfirmDialogComponent, DialogShellComponent],
      imports: [NoopAnimationsModule, MatDialogModule, MatButtonModule],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ConfirmDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  it('muestra el título y el mensaje recibidos vía MAT_DIALOG_DATA', async () => {
    await setup(baseData);
    expect(el().textContent).toContain('Eliminar tarea');
    expect(el().textContent).toContain('¿Seguro que deseas eliminar esto?');
  });

  it('sin confirmLabel/intent: botón "Eliminar" en rojo y subtítulo "No se puede deshacer"', async () => {
    await setup(baseData);
    const shell = el().querySelector('app-dialog-shell')!;
    expect(shell.classList.contains('dlg-intent--crit')).toBe(true);
    expect(el().querySelector('.dlg-primary')?.textContent?.trim()).toBe('Eliminar');
    expect(el().querySelector('.dlg-subtitle')?.textContent?.trim()).toBe('No se puede deshacer');
  });

  it('con confirmLabel e intent warn: usa ese texto y color, sin subtítulo por defecto', async () => {
    await setup({ ...baseData, confirmLabel: 'Desactivar', intent: 'warn' });
    expect(el().querySelector('app-dialog-shell')!.classList.contains('dlg-intent--warn')).toBe(true);
    expect(el().querySelector('.dlg-primary')?.textContent?.trim()).toBe('Desactivar');
    expect(el().querySelector('.dlg-subtitle')).toBeNull();
  });

  it('subtítulo explícito tiene prioridad', async () => {
    await setup({ ...baseData, subtitle: 'Cliente Sarkany' });
    expect(el().querySelector('.dlg-subtitle')?.textContent?.trim()).toBe('Cliente Sarkany');
  });

  it('expone data con title y message', async () => {
    await setup(baseData);
    expect(component.data.title).toBe('Eliminar tarea');
    expect(component.data.message).toBe('¿Seguro que deseas eliminar esto?');
  });
});
