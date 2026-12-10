import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { CommonModule } from '@angular/common';
import {
  ConfirmCloseDialogComponent,
  ConfirmCloseDialogData,
} from './confirm-close-dialog.component';
import { DialogShellComponent } from '../../../../shared/components/dialog-shell/dialog-shell.component';

const baseData: ConfirmCloseDialogData = {
  mode: 'DONE',
  taskType: 'SERVER_HOST_MAINTENANCE',
  config: {
    taskType: 'SERVER_HOST_MAINTENANCE',
    defaultTimeMinutes: 90,
    odooTagIds: [1],
    odooTagNames: ['Virtualización'],
    ticketDescription: null,
    timesheetDescription: null,
    ondraOwnedHosts: [],
    updatedAt: '2026-01-01T00:00:00Z',
  },
  odooTicketId: 1234,
  issuesSummary: { dcdiagErrors: [], veeamMissing: false, emptyFields: [] },
};

describe('ConfirmCloseDialogComponent', () => {
  let component: ConfirmCloseDialogComponent;
  let fixture: ComponentFixture<ConfirmCloseDialogComponent>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<ConfirmCloseDialogComponent>>;

  function setup(data: ConfirmCloseDialogData): Promise<void> {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    TestBed.resetTestingModule();
    return TestBed.configureTestingModule({
      declarations: [ConfirmCloseDialogComponent, DialogShellComponent],
      imports: [
        NoopAnimationsModule,
        CommonModule,
        ReactiveFormsModule,
        MatButtonModule,
        MatDialogModule,
        MatFormFieldModule,
        MatInputModule,
      ],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    }).compileComponents().then(() => {
      fixture = TestBed.createComponent(ConfirmCloseDialogComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });
  }

  describe('dialog-shell', () => {
    const shell = () => (fixture.nativeElement as HTMLElement).querySelector('app-dialog-shell')!;

    it('DONE sin alertas → intención ok, subtítulo con el tipo de tarea', async () => {
      await setup(baseData);
      expect(shell().classList.contains('dlg-intent--ok')).toBe(true);
      expect((fixture.nativeElement as HTMLElement).querySelector('.dlg-subtitle')?.textContent?.trim())
        .toBe('Mantenimiento de hosts VMware');
    });

    it('DONE con alertas → intención warn', async () => {
      await setup({ ...baseData, issuesSummary: { dcdiagErrors: ['x'], veeamMissing: false, emptyFields: [] } });
      expect(shell().classList.contains('dlg-intent--warn')).toBe(true);
    });

    it('NOT_DONE → intención warn y aviso como dlg-callout', async () => {
      await setup({ ...baseData, mode: 'NOT_DONE' });
      expect(shell().classList.contains('dlg-intent--warn')).toBe(true);
      expect((fixture.nativeElement as HTMLElement).querySelector('.dlg-callout--warn')).not.toBeNull();
    });
  });

  describe('modo DONE', () => {
    it('muestra el tiempo formateado', async () => {
      await setup(baseData);
      expect(component.formattedTime).toBe('1:30 h');
    });

    it('devuelve { confirmed: true } al confirmar', async () => {
      await setup(baseData);
      component.confirm();
      expect(dialogRef.close).toHaveBeenCalledWith({ confirmed: true });
    });

    it('devuelve null al cancelar', async () => {
      await setup(baseData);
      component.cancel();
      expect(dialogRef.close).toHaveBeenCalledWith(null);
    });

    it('detecta alertas cuando hay errores DCDiag', async () => {
      await setup({ ...baseData, issuesSummary: { dcdiagErrors: ['ERROR: DNS'], veeamMissing: false, emptyFields: [] } });
      expect(component.hasAlerts).toBe(true);
    });
  });

  describe('modo NOT_DONE', () => {
    it('no muestra tags ni ticket', async () => {
      await setup({ ...baseData, mode: 'NOT_DONE' });
      expect(component.showTags).toBe(false);
      expect(component.showTicket).toBe(false);
    });

    it('reasonCtrl existe y comienza vacío', async () => {
      await setup({ ...baseData, mode: 'NOT_DONE' });
      expect(component.reasonCtrl.value).toBe('');
    });

    it('devuelve { confirmed: true, reason } al confirmar con motivo', async () => {
      await setup({ ...baseData, mode: 'NOT_DONE' });
      component.reasonCtrl.setValue('Cliente canceló');
      component.confirm();
      expect(dialogRef.close).toHaveBeenCalledWith({
        confirmed: true,
        reason: 'Cliente canceló',
      });
    });

    it('no cierra si el motivo está vacío', async () => {
      await setup({ ...baseData, mode: 'NOT_DONE' });
      component.reasonCtrl.setValue('');
      component.confirm();
      expect(dialogRef.close).not.toHaveBeenCalled();
    });
  });
});
