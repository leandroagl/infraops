import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { WindowsControlFieldsComponent } from './windows-control-fields.component';

describe('WindowsControlFieldsComponent', () => {
  let fixture: ComponentFixture<WindowsControlFieldsComponent>;
  let component: WindowsControlFieldsComponent;
  const el = (): HTMLElement => fixture.nativeElement;

  function create(value: Record<string, unknown> = {}, showMissing = false): FormGroup {
    const v = { updates: null, restartScript: null, notChecked: false, notCheckedReason: '', ...value };
    const group = new FormGroup({
      updates: new FormControl(v.updates),
      restartScript: new FormControl(v.restartScript),
      notChecked: new FormControl(v.notChecked),
      notCheckedReason: new FormControl(v.notCheckedReason),
    });
    fixture = TestBed.createComponent(WindowsControlFieldsComponent);
    component = fixture.componentInstance;
    component.group = group;
    component.showMissing = showMissing;
    fixture.detectChanges();
    return group;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [WindowsControlFieldsComponent],
      imports: [
        ReactiveFormsModule, NoopAnimationsModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatSelectModule,
      ],
    }).compileComponents();
  });

  it('sin valores, ambos selects muestran "Sin controlar"', () => {
    create();
    const selects = Array.from(el().querySelectorAll('mat-select'));
    expect(selects.map(s => s.textContent?.trim())).toEqual(['Sin controlar', 'Sin controlar']);
  });

  it('"No se pudo controlar" reemplaza los selects por el motivo', () => {
    create({ notChecked: true });
    expect(el().querySelector('mat-select')).toBeNull();
    expect(el().querySelector('mat-label')?.textContent).toContain('Motivo');
    expect(el().querySelector('input[matInput]')).toBeTruthy();
  });

  it('en solo lectura el motivo se ve completo, como texto', () => {
    const reason = 'Servidor apagado por obra eléctrica, el cliente avisa cuando vuelve';
    const group = create({ notChecked: true, notCheckedReason: reason });
    group.disable();
    fixture.detectChanges();
    expect(el().querySelector('input[matInput]')).toBeNull();
    expect(el().querySelector('.wcf-reason-text')?.textContent).toContain(reason);
  });

  it('al desmarcar vuelven los selects con el valor previo', () => {
    const group = create({ updates: 'pending', restartScript: 'ok', notChecked: true });
    group.get('notChecked')!.setValue(false);
    fixture.detectChanges();
    expect(el().querySelectorAll('mat-select').length).toBe(2);
    expect(group.get('updates')!.value).toBe('pending');
  });

  it('showMissing marca solo si falta cargar algo', () => {
    create({}, true);
    expect(el().querySelector('.wcf--missing')).toBeTruthy();
    create({ updates: 'ok', restartScript: 'ok' }, true);
    expect(el().querySelector('.wcf--missing')).toBeNull();
    create({}, false);
    expect(el().querySelector('.wcf--missing')).toBeNull();
  });

  it('selectClass por severidad', () => {
    create();
    expect(component.selectClass(null)).toBe('mf-sel--na');
    expect(component.selectClass('ok')).toBe('mf-sel--ok');
    expect(component.selectClass('pending')).toBe('mf-sel--warn');
    expect(component.selectClass('no_task')).toBe('mf-sel--warn');
    expect(component.selectClass('failed')).toBe('mf-sel--crit');
    expect(component.selectClass('error')).toBe('mf-sel--crit');
  });
});
