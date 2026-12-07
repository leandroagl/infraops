import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { DeviationTextsDialogComponent, DeviationTextsDialogData } from './deviation-texts-dialog.component';
import { DeviationRulesService } from '../../../../core/services/deviation-rules.service';
import { DeviationCatalogSignal } from '../../../../core/models/deviation-rule.models';

const SIGNAL: DeviationCatalogSignal = {
  key: 'maxUsedSpacePct', label: '% de espacio usado', valueType: 'number', operator: 'gte',
  phrase: { before: 'Espacio usado llega a', after: '% o más' }, enabled: true, thresholdNumber: 90,
  ticketTitle: 'Título propio', ticketDescription: null,
  defaultTicketTitle: '[{tipo}] {cliente}: {señal} ({valor})',
  defaultTicketDescription: 'Durante el control de {tipo} se detectó un desvío: {señal} ({valor}).',
  overrides: [],
};

describe('DeviationTextsDialogComponent', () => {
  let fixture: ComponentFixture<DeviationTextsDialogComponent>;
  let component: DeviationTextsDialogComponent;
  let svc: jasmine.SpyObj<DeviationRulesService>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<DeviationTextsDialogComponent>>;

  beforeEach(async () => {
    svc = jasmine.createSpyObj('DeviationRulesService', ['upsertRule']);
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    const data: DeviationTextsDialogData = { taskType: 'QNAP_MAINTENANCE', signal: SIGNAL, groupLabel: 'QNAP/NAS' };
    await TestBed.configureTestingModule({
      declarations: [DeviationTextsDialogComponent],
      imports: [NoopAnimationsModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatSnackBarModule],
      providers: [
        { provide: DeviationRulesService, useValue: svc },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DeviationTextsDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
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

  it('guardar llama upsertRule con los textos (vacío → null) y cierra con la señal devuelta', () => {
    const updated = { ...SIGNAL, ticketTitle: 'Nuevo' };
    svc.upsertRule.and.returnValue(of(updated));
    component.form.setValue({ ticketTitle: 'Nuevo', ticketDescription: '  ' });
    component.save();
    expect(svc.upsertRule).toHaveBeenCalledWith('QNAP_MAINTENANCE', 'maxUsedSpacePct', {
      ticketTitle: 'Nuevo', ticketDescription: null,
    });
    expect(dialogRef.close).toHaveBeenCalledWith(updated);
  });

  it('restaurar predeterminados envía null en ambos', () => {
    svc.upsertRule.and.returnValue(of({ ...SIGNAL, ticketTitle: null }));
    component.restoreDefaults();
    expect(svc.upsertRule).toHaveBeenCalledWith('QNAP_MAINTENANCE', 'maxUsedSpacePct', {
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
