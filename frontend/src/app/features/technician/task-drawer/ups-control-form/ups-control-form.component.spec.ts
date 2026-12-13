import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, SimpleChange } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { UpsControlFormComponent } from './ups-control-form.component';
import { CardShellComponent } from '../../../../shared/components/card-shell/card-shell.component';
import { UpsAsset } from '../../../../core/models/infradoc.models';
import { UpsControlPayload } from '../../../../core/models/maintenance-log.models';

const UNITS: UpsAsset[] = [
  { assetId: 20, name: 'UPS Rack Principal', batteryInstalled: '2025-06-01', watts: 900, va: 1500 },
  { assetId: 21, name: 'UPS Recepción',      batteryInstalled: null,         watts: null, va: null },
];

function init(
  component: UpsControlFormComponent,
  fixture: ComponentFixture<UpsControlFormComponent>,
  units: UpsAsset[] = UNITS,
  existingPayload?: UpsControlPayload,
): void {
  component.units = units;
  component.existingPayload = existingPayload;
  component.ngOnChanges({ units: new SimpleChange(undefined, units, true) });
  fixture.detectChanges();
}

describe('UpsControlFormComponent', () => {
  let component: UpsControlFormComponent;
  let fixture: ComponentFixture<UpsControlFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [UpsControlFormComponent, CardShellComponent],
      imports: [
        ReactiveFormsModule,
        NoopAnimationsModule,
        MatFormFieldModule,
        MatSelectModule,
        MatInputModule,
        MatButtonModule,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture   = TestBed.createComponent(UpsControlFormComponent);
    component = fixture.componentInstance;
  });

  it('arma una fila por asset UPS', () => {
    init(component, fixture);
    expect(component.unitRows.length).toBe(2);
  });

  it('emite requestComplete con payload { type:"UPS_CONTROL", units }', () => {
    init(component, fixture);
    const emitted: UpsControlPayload[] = [];
    component.requestComplete.subscribe(p => emitted.push(p));
    component.submit();
    expect(emitted.length).toBe(1);
    expect(emitted[0].type).toBe('UPS_CONTROL');
    expect(emitted[0].units.length).toBe(2);
  });

  it('build lleva el snapshot de InfraDoc (id, name, batteryInstalled) + los estados cargados', () => {
    init(component, fixture);
    component.unitRows.at(0).patchValue({
      batteryState: 'replace',
      alarmsPresent: true,
      alarmsText: 'overload',
      loadState: 'overloaded',
      commState: 'down',
    });
    const payload = component.buildPayload();
    expect(payload.units[0].infradocAssetId).toBe(20);
    expect(payload.units[0].name).toBe('UPS Rack Principal');
    expect(payload.units[0].batteryInstalled).toBe('2025-06-01'); // referencia de solo lectura
    expect(payload.units[0].batteryState).toBe('replace');
    expect(payload.units[0].alarmsPresent).toBe(true);
    expect(payload.units[0].loadState).toBe('overloaded');
    expect(payload.units[0].commState).toBe('down');
  });

  it('textos vacíos → null (alarmsText/notes)', () => {
    init(component, fixture);
    component.unitRows.at(0).patchValue({ alarmsText: '   ' });
    component.form.patchValue({ notes: '  ' });
    const payload = component.buildPayload();
    expect(payload.units[0].alarmsText).toBeNull();
    expect(payload.notes).toBeUndefined();
  });

  it('patchea desde existingPayload casando por infradocAssetId', () => {
    const payload: UpsControlPayload = {
      type: 'UPS_CONTROL',
      units: [
        { infradocAssetId: 21, name: 'UPS Recepción', batteryInstalled: null,
          batteryState: 'degraded', alarmsPresent: false, alarmsText: null,
          loadState: 'ok', commState: 'not_managed' },
      ],
      notes: 'cambiar batería en Q1',
    };
    init(component, fixture, UNITS, payload);
    // índice 1 = UPS Recepción (id 21)
    expect(component.unitRows.at(1).get('batteryState')?.value).toBe('degraded');
    expect(component.unitRows.at(1).get('commState')?.value).toBe('not_managed');
    expect(component.form.get('notes')?.value).toBe('cambiar batería en Q1');
  });

  it('estado vacío cuando no hay units y no rompe el build', () => {
    init(component, fixture, []);
    expect(component.unitRows.length).toBe(0);
    const payload = component.buildPayload();
    expect(payload.type).toBe('UPS_CONTROL');
    expect(payload.units).toEqual([]);
  });

  it('deshabilita el formulario cuando readOnly es true', () => {
    component.units = UNITS;
    component.readOnly = true;
    component.ngOnChanges({ units: new SimpleChange(undefined, UNITS, true) });
    fixture.detectChanges();
    expect(component.form.disabled).toBe(true);
  });

  it('save emite requestSave y submitNotDone emite requestNotDone', () => {
    init(component, fixture);
    let saved = 0;
    let notDone = false;
    component.requestSave.subscribe(() => saved++);
    component.requestNotDone.subscribe(() => { notDone = true; });
    component.save();
    component.submitNotDone();
    expect(saved).toBe(1);
    expect(notDone).toBe(true);
  });

  describe('cardHealth', () => {
    it('crit si la batería está a reemplazar', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ batteryState: 'replace' });
      expect(component.cardHealth(0)).toBe('crit');
    });
    it('crit si hay alarmas activas', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ alarmsPresent: true });
      expect(component.cardHealth(0)).toBe('crit');
    });
    it('crit si la carga está sobrecargada', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ loadState: 'overloaded' });
      expect(component.cardHealth(0)).toBe('crit');
    });
    it('crit si la comunicación está caída', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ commState: 'down' });
      expect(component.cardHealth(0)).toBe('crit');
    });
    it('warn si la batería está degradada', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ batteryState: 'degraded' });
      expect(component.cardHealth(0)).toBe('warn');
    });
    it('crit gana sobre warn cuando coexisten', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ batteryState: 'degraded', alarmsPresent: true });
      expect(component.cardHealth(0)).toBe('crit');
    });
    it('ok cuando no hay desvíos', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ batteryState: 'ok', alarmsPresent: false, loadState: 'ok', commState: 'ok' });
      expect(component.cardHealth(0)).toBe('ok');
    });
    it('ok (sin datos) con la fila vacía', () => {
      init(component, fixture);
      expect(component.cardHealth(0)).toBe('ok');
    });
  });

  describe('card-shell', () => {
    const shells = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('app-card-shell .cs')) as HTMLElement[];

    it('una card común por UPS con el nombre, sin colapsar', () => {
      init(component, fixture);
      expect(shells().length).toBe(2);
      expect(shells()[0].querySelector('.cs-name')?.textContent).toContain('UPS Rack Principal');
      expect(shells()[0].querySelector('.cs-toggle')).toBeNull();
    });

    it('cardState: info sin datos, si no el cardHealth', () => {
      init(component, fixture);
      expect(component.cardState(0)).toBe('info');
      component.unitRows.at(0).patchValue({ batteryState: 'ok' });
      expect(component.cardState(0)).toBe('ok');
      component.unitRows.at(0).patchValue({ alarmsPresent: true });
      expect(component.cardState(0)).toBe('crit');
    });

    it('la card toma el color de cardState', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ batteryState: 'degraded' });
      fixture.detectChanges();
      expect(shells()[0].classList).toContain('cs--warn');
      expect(shells()[1].classList).toContain('cs--info');
    });
  });

  describe('badge de estado', () => {
    it('badge--neutral / "Sin datos" con la fila vacía', () => {
      init(component, fixture);
      expect(component.statusBadgeClass(0)).toBe('badge--neutral');
      expect(component.statusBadgeLabel(0)).toBe('Sin datos');
    });
    it('badge--crit / "Crítico" ante un desvío crítico', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ alarmsPresent: true });
      expect(component.statusBadgeClass(0)).toBe('badge--crit');
      expect(component.statusBadgeLabel(0)).toBe('Crítico');
    });
    it('badge--warn / "Revisar" ante batería degradada', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ batteryState: 'degraded' });
      expect(component.statusBadgeClass(0)).toBe('badge--warn');
      expect(component.statusBadgeLabel(0)).toBe('Revisar');
    });
    it('badge--ok / "OK" cuando todo está en parámetros', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ batteryState: 'ok', alarmsPresent: false, loadState: 'ok', commState: 'ok' });
      expect(component.statusBadgeClass(0)).toBe('badge--ok');
      expect(component.statusBadgeLabel(0)).toBe('OK');
    });
    it('conserva salud y badge con el form deshabilitado (readOnly)', () => {
      init(component, fixture);
      component.unitRows.at(0).patchValue({ alarmsPresent: true });
      component.readOnly = true;
      component.ngOnChanges({ readOnly: new SimpleChange(false, true, false) });
      expect(component.form.disabled).toBe(true);
      expect(component.cardHealth(0)).toBe('crit');
      expect(component.statusBadgeLabel(0)).toBe('Crítico');
    });
  });
});
