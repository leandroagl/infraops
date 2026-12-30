import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { DialogShellComponent } from '../../../../shared/components/dialog-shell/dialog-shell.component';
import { SignalTextsDialogComponent, SignalTextsDialogData } from './signal-texts-dialog.component';
import { SignalRuleView, SignalRulesApi } from '../signal-rules.models';

const SIGNAL: SignalRuleView = {
  key: 'maxUsedSpacePct', label: '% de espacio usado', valueType: 'number',
  phrase: { before: 'Espacio usado llega a', after: '% o más' }, enabled: true, thresholdNumber: 90,
  ticketTitle: 'Título propio', ticketDescription: null,
  defaultTicketTitle: '[{tipo}] {cliente}: {señal} ({valor})',
  defaultTicketDescription: 'Durante el control de {tipo} se detectó un desvío: {señal} ({valor}).',
  overrides: [],
};

describe('SignalTextsDialogComponent', () => {
  let fixture: ComponentFixture<SignalTextsDialogComponent>;
  let component: SignalTextsDialogComponent;
  let svc: jasmine.SpyObj<SignalRulesApi>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<SignalTextsDialogComponent>>;

  beforeEach(async () => {
    svc = jasmine.createSpyObj('SignalRulesApi', ['upsertRule']);
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    const data: SignalTextsDialogData = { signal: SIGNAL, groupLabel: 'QNAP/NAS', api: svc, variables: ['{cliente}', '{tipo}', '{señal}', '{valor}', '{umbral}'] };
    await TestBed.configureTestingModule({
      declarations: [SignalTextsDialogComponent, DialogShellComponent],
      imports: [NoopAnimationsModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatSnackBarModule],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SignalTextsDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('usa dialog-shell accent con la señal de título y el grupo de subtítulo', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-dialog-shell')!.classList.contains('dlg-intent--accent')).toBe(true);
    expect(el.querySelector('.dlg-subtitle')?.textContent).toContain(component.data.groupLabel);
    expect(el.querySelector('.dlg-primary')?.textContent?.trim()).toBe('Guardar');
  });

  it('carga los textos actuales y muestra los defaults como placeholder', () => {
    expect(component.form.value).toEqual({ ticketTitle: 'Título propio', ticketDescription: '' });
    const placeholders = Array.from(fixture.nativeElement.querySelectorAll('input, textarea')).map(
      (e: any) => e.getAttribute('placeholder'),
    );
    expect(placeholders).toContain('[{tipo}] {cliente}: {señal} ({valor})');
    expect(placeholders).toContain('Durante el control de {tipo} se detectó un desvío: {señal} ({valor}).');
  });

  it('muestra hint con las variables', () => {
    const text = fixture.nativeElement.textContent;
    for (const v of ['{cliente}', '{señal}', '{valor}', '{umbral}']) expect(text).toContain(v);
  });

  it('muestra solo las variables recibidas en data', () => {
    component.data.variables = ['{cliente}', '{detalle}'];
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('{detalle}');
    expect(text).not.toContain('{umbral}');
  });

  it('guardar llama upsertRule con los textos (vacío → null) y cierra con la señal devuelta', () => {
    const updated = { ...SIGNAL, ticketTitle: 'Nuevo' };
    svc.upsertRule.and.returnValue(of(updated));
    component.form.setValue({ ticketTitle: 'Nuevo', ticketDescription: '  ' });
    component.save();
    expect(svc.upsertRule).toHaveBeenCalledWith('maxUsedSpacePct', {
      ticketTitle: 'Nuevo', ticketDescription: null,
    });
    expect(dialogRef.close).toHaveBeenCalledWith(updated);
  });

  it('restaurar predeterminados envía null en ambos', () => {
    svc.upsertRule.and.returnValue(of({ ...SIGNAL, ticketTitle: null }));
    component.restoreDefaults();
    expect(svc.upsertRule).toHaveBeenCalledWith('maxUsedSpacePct', {
      ticketTitle: null, ticketDescription: null,
    });
    expect(dialogRef.close).toHaveBeenCalled();
  });

  it('cancelar cierra sin guardar', () => {
    component.cancel();
    expect(svc.upsertRule).not.toHaveBeenCalled();
    expect(dialogRef.close).toHaveBeenCalledWith(undefined);
  });
});
