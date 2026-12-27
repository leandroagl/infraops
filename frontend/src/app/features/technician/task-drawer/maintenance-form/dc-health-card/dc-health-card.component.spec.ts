import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule, FormGroup, FormControl } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { CommonModule } from '@angular/common';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { Pipe, PipeTransform } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSelectModule } from '@angular/material/select';
import { WindowsControlFieldsComponent } from '../windows-control-fields/windows-control-fields.component';
import { DcHealthCardComponent } from './dc-health-card.component';
import { CardShellComponent } from '../../../../../shared/components/card-shell/card-shell.component';
import { InfraAsset } from '../../../../../core/models/infradoc.models';
import { DcHealthSnapshot } from '../../../../../core/models/maintenance-log.models';

@Pipe({
    name: 'localDate',
    standalone: false
})
class MockLocalDatePipe implements PipeTransform {
  transform(value: string): string { return value; }
}

const makeDc = (): InfraAsset => ({
  assetId: 1,
  name: 'DC01',
  ip: '192.168.1.10',
  bmcIp: null,
  bmcType: null,
  os: 'Windows Server 2022',
  make: null,
  model: null,
  uri1: null,
  uri2: null,
});

const makeSnapshot = (overrides: Partial<DcHealthSnapshot> = {}): DcHealthSnapshot => ({
  is_dc: true,
  dc_name: 'DC01',
  domain: 'contoso.local',
  collected_at: '2026-06-17T10:00:00Z',
  repl_healthy: true,
  repl_failures: 0,
  repl_partners: 1,
  repl_max_age_hours: 1,
  dns_test_pass: true,
  dns_service_ok: true,
  dns_srv_ok: true,
  dns_zone_count: 3,
  sysvol_state_ok: true,
  sysvol_backlog: 0,
  sysvol_replication: 'DFSR',
  warnings: [],
  ...overrides,
});

describe('DcHealthCardComponent', () => {
  let component: DcHealthCardComponent;
  let fixture: ComponentFixture<DcHealthCardComponent>;

  const createComponent = (readOnly = false) => {
    const formGroup = new FormGroup({
      rawJson: new FormControl(''),
      updates: new FormControl<string | null>('ok'),
      restartScript: new FormControl<string | null>('ok'),
      notChecked: new FormControl(false),
      notCheckedReason: new FormControl(''),
    });
    fixture = TestBed.createComponent(DcHealthCardComponent);
    component = fixture.componentInstance;
    component.dc = makeDc();
    component.formGroup = formGroup;
    component.readOnly = readOnly;
    fixture.detectChanges();
    return formGroup;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [DcHealthCardComponent, WindowsControlFieldsComponent, MockLocalDatePipe, CardShellComponent],
      imports: [
        CommonModule,
        ReactiveFormsModule,
        NoopAnimationsModule,
        MatFormFieldModule,
        MatInputModule,
        MatButtonModule,
        MatCheckboxModule,
        MatSelectModule,
      ],
    }).compileComponents();
  });

  it('muestra textarea cuando rawJson está vacío', () => {
    createComponent();
    const textarea = fixture.nativeElement.querySelector('textarea');
    expect(textarea).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.dc-display')).toBeNull();
  });

  it('parsea JSON válido con is_dc: true y muestra display', () => {
    const fg = createComponent();
    fg.get('rawJson')!.setValue(JSON.stringify(makeSnapshot()));
    fixture.detectChanges();
    expect(component.parsed).toBeTruthy();
    expect(component.parseError).toBeNull();
    expect(fixture.nativeElement.querySelector('.dc-display')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('textarea')).toBeNull();
  });

  it('muestra error semántico cuando is_dc === false', () => {
    const fg = createComponent();
    fg.get('rawJson')!.setValue(JSON.stringify(makeSnapshot({ is_dc: false })));
    fixture.detectChanges();
    expect(component.parsed).toBeNull();
    expect(component.parseError).toContain('controlador de dominio');
    expect(fixture.nativeElement.querySelector('.dc-parse-error')).toBeTruthy();
  });

  it('muestra error de parseo ante JSON malformado', () => {
    const fg = createComponent();
    fg.get('rawJson')!.setValue('{ invalid json }');
    fixture.detectChanges();
    expect(component.parsed).toBeNull();
    expect(component.parseError).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.dc-parse-error')).toBeTruthy();
  });

  it('no muestra textarea en modo readOnly cuando no hay snapshot', () => {
    createComponent(true);
    expect(fixture.nativeElement.querySelector('textarea')).toBeNull();
  });

  it('botón Editar limpia parsed y vuelve al textarea', () => {
    const fg = createComponent();
    fg.get('rawJson')!.setValue(JSON.stringify(makeSnapshot()));
    fixture.detectChanges();
    expect(component.parsed).toBeTruthy();

    component.edit();
    fixture.detectChanges();

    expect(component.parsed).toBeNull();
    expect(fixture.nativeElement.querySelector('textarea')).toBeTruthy();
  });

  it('statusClass devuelve dc-badge--ok para true, dc-badge--crit para false, dc-badge--na para null', () => {
    createComponent();
    expect(component.statusClass(true)).toBe('dc-badge--ok');
    expect(component.statusClass(false)).toBe('dc-badge--crit');
    expect(component.statusClass(null)).toBe('dc-badge--na');
  });

  it('muestra sección de warnings cuando hay warnings en el snapshot', () => {
    const fg = createComponent();
    fg.get('rawJson')!.setValue(JSON.stringify(makeSnapshot({ warnings: ['Replication lag detected'] })));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.dc-warnings')).toBeTruthy();
  });

  describe('card-shell', () => {
    const shell = () => fixture.nativeElement.querySelector('app-card-shell .cs') as HTMLElement;
    const load = (overrides: Partial<DcHealthSnapshot> = {}) => {
      const fg = createComponent();
      fg.get('rawJson')!.setValue(JSON.stringify(makeSnapshot(overrides)));
      fixture.detectChanges();
    };

    it('formato común con nombre e IP, sin colapsar', () => {
      createComponent();
      expect(shell().querySelector('.cs-name')?.textContent).toContain('DC01');
      expect(shell().querySelector('.cs-title')?.textContent).toContain('192.168.1.10');
      expect(shell().querySelector('.cs-toggle')).toBeNull();
    });

    it('info sin snapshot cargado', () => {
      createComponent();
      expect(component.cardState).toBe('info');
      expect(shell().classList).toContain('cs--info');
    });

    it('ok con snapshot sano', () => {
      load();
      expect(component.cardState).toBe('ok');
    });

    it('crit con algún chequeo en false o fallos de replicación', () => {
      load({ dns_srv_ok: false });
      expect(component.cardState).toBe('crit');
      load({ repl_failures: 2 });
      expect(component.cardState).toBe('crit');
      expect(shell().classList).toContain('cs--crit');
    });

    it('warn con advertencias del script', () => {
      load({ warnings: ['Replication lag detected'] });
      expect(component.cardState).toBe('warn');
    });
  });

  describe('control del equipo', () => {
    const text = (): string => fixture.nativeElement.textContent;
    const load = (group: FormGroup, value: Record<string, unknown>, snapshot = makeSnapshot()): void => {
      group.patchValue({ rawJson: JSON.stringify(snapshot), ...value });
      fixture.detectChanges();
    };

    it('muestra los campos de updates y reinicio', () => {
      createComponent();
      expect(fixture.nativeElement.querySelector('app-windows-control-fields')).toBeTruthy();
    });

    it('"No se pudo controlar" oculta el JSON y el snapshot', () => {
      const group = createComponent();
      group.patchValue({ notChecked: true });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('textarea')).toBeNull();
      load(group, {});
      expect(fixture.nativeElement.querySelector('.dc-display')).toBeNull();
      expect(component.cardState).toBe('warn');
    });

    it('cardState combina snapshot y campos', () => {
      const group = createComponent();
      expect(component.cardState).toBe('info');
      load(group, {});
      expect(component.cardState).toBe('ok');
      load(group, { updates: 'pending' });
      expect(component.cardState).toBe('warn');
      load(group, { updates: 'failed' });
      expect(component.cardState).toBe('crit');
      load(group, { updates: null });
      expect(component.cardState).toBe('info');
      load(group, { updates: null }, makeSnapshot({ repl_healthy: false }));
      expect(component.cardState).toBe('crit');
    });

    it('DNS o SYSVOL sin resultado es advertencia; replicación null no (DC único)', () => {
      const group = createComponent();
      load(group, {}, makeSnapshot({ dns_test_pass: null }));
      expect(component.cardState).toBe('warn');
      load(group, {}, makeSnapshot({ sysvol_state_ok: null }));
      expect(component.cardState).toBe('warn');
      load(group, {}, makeSnapshot({ repl_healthy: null }));
      expect(component.cardState).toBe('ok');
    });

    it('showMissing avisa si falta el JSON', () => {
      const group = createComponent();
      component.showMissing = true;
      fixture.detectChanges();
      expect(text()).toContain('Falta el JSON de este DC');
      load(group, {});
      expect(text()).not.toContain('Falta el JSON');
    });

    it('Editar no es submit: Enter en otro campo no lo dispara', () => {
      load(createComponent(), {});
      expect(fixture.nativeElement.querySelector('.dc-edit-btn').type).toBe('button');
    });

    it('Editar con el JSON cargado no dice que falta', () => {
      const group = createComponent();
      component.showMissing = true;
      load(group, {});
      component.edit();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('textarea')).toBeTruthy();
      expect(text()).not.toContain('Falta el JSON');
    });

    it('avisa si el JSON es de otro equipo', () => {
      const group = createComponent();
      load(group, {}, makeSnapshot({ dc_name: 'DC02' }));
      expect(text()).toContain('El JSON es de DC02');
      load(group, {}, makeSnapshot({ dc_name: 'dc01.contoso.local' }));
      expect(text()).not.toContain('El JSON es de');
    });

    it('solo lectura con log viejo: muestra el snapshot sin pedir datos', () => {
      const group = createComponent(true);
      load(group, { updates: null, restartScript: null });
      expect(fixture.nativeElement.querySelector('.dc-display')).toBeTruthy();
      expect(text()).not.toContain('Falta el JSON');
    });
  });
});
