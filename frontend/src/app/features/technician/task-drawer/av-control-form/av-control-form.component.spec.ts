import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, SimpleChange } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { AvControlFormComponent } from './av-control-form.component';
import { CardShellComponent } from '../../../../shared/components/card-shell/card-shell.component';
import { SecurityLicense } from '../../../../core/models/infradoc.models';
import { AvControlPayload } from '../../../../core/models/maintenance-log.models';

const LICENSES: SecurityLicense[] = [
  { infradocSoftwareId: 7,  productName: 'Kaspersky Endpoint Security', version: '12',  licenseType: 'Device', seats: 25, expiresAt: '2027-03-15' },
  { infradocSoftwareId: 12, productName: 'Trend Micro Worry-Free',      version: null, licenseType: 'User',   seats: 10, expiresAt: '2026-12-20' },
];

function init(
  component: AvControlFormComponent,
  fixture: ComponentFixture<AvControlFormComponent>,
  licenses: SecurityLicense[] = LICENSES,
  existingPayload?: AvControlPayload,
): void {
  component.licenses = licenses;
  component.existingPayload = existingPayload;
  component.ngOnChanges({ licenses: new SimpleChange(undefined, licenses, true) });
  fixture.detectChanges();
}

describe('AvControlFormComponent', () => {
  let component: AvControlFormComponent;
  let fixture: ComponentFixture<AvControlFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AvControlFormComponent, CardShellComponent],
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
    fixture   = TestBed.createComponent(AvControlFormComponent);
    component = fixture.componentInstance;
  });

  describe('inicialización', () => {
    it('crea un FormArray con un grupo por licencia', () => {
      init(component, fixture);
      expect(component.licenseRows.length).toBe(2);
    });

    it('conteos arrancan en null', () => {
      init(component, fixture);
      const first = component.licenseRows.at(0);
      expect(first.get('devicesInConsole')?.value).toBeNull();
      expect(first.get('offlineDevices')?.value).toBeNull();
      expect(first.get('quarantineCleaned')?.value).toBeNull();
    });

    it('notas vacías por defecto', () => {
      init(component, fixture);
      expect(component.form.get('notes')?.value).toBe('');
    });
  });

  describe('card-shell', () => {
    const shells = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('app-card-shell .cs')) as HTMLElement[];

    it('una card común por licencia con el producto, sin colapsar', () => {
      init(component, fixture);
      expect(shells().length).toBe(2);
      expect(shells()[0].querySelector('.cs-name')?.textContent).toContain('Kaspersky Endpoint Security');
      expect(shells()[0].querySelector('.cs-toggle')).toBeNull();
    });

    it('cardState: info sin datos, si no el cardHealth', () => {
      init(component, fixture);
      expect(component.cardState(0)).toBe('info');
      component.licenseRows.at(0).patchValue({ offlineDevices: 0, outdatedDevices: 0, devicesInConsole: 20 });
      expect(component.cardState(0)).toBe(component.cardHealth(0));
      component.licenseRows.at(0).patchValue({ offlineDevices: 3 });
      expect(component.cardState(0)).toBe('warn');
    });

    it('la card toma el color de cardState', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ outdatedDevices: 2 });
      fixture.detectChanges();
      expect(shells()[0].classList).toContain('cs--warn');
      expect(shells()[1].classList).toContain('cs--info');
    });
  });

  describe('usagePct', () => {
    it('devices/seats·100 redondeado a un decimal', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 27 }); // 27/25
      expect(component.usagePct(0)).toBe(108);
    });

    it('null si no cargó equipos en consola', () => {
      init(component, fixture);
      expect(component.usagePct(0)).toBeNull();
    });

    it('null si la licencia no tiene seats', () => {
      const noSeats: SecurityLicense[] = [{ ...LICENSES[0], seats: null }];
      init(component, fixture, noSeats);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 5 });
      expect(component.usagePct(0)).toBeNull();
    });
  });

  describe('usageState', () => {
    it('sin dato → lo', () => {
      init(component, fixture);
      expect(component.usageState(0)).toBe('lo');
    });

    it('> 100% → crit', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 30 }); // 120%
      expect(component.usageState(0)).toBe('crit');
    });

    it('< 70% → warn', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 10 }); // 40%
      expect(component.usageState(0)).toBe('warn');
    });

    it('entre 70 y 100 → ok', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 20 }); // 80%
      expect(component.usageState(0)).toBe('ok');
    });
  });

  describe('countClass', () => {
    it('null → sin clase', () => {
      expect(component.countClass(null, 'is-warn')).toBe('');
    });

    it('0 → is-ok', () => {
      expect(component.countClass(0, 'is-warn')).toBe('is-ok');
    });

    it('> 0 → clase de alerta pasada', () => {
      expect(component.countClass(3, 'is-crit')).toBe('is-crit');
    });
  });

  describe('toggles de detalle', () => {
    it('showOfflineHostnames true solo si hay equipos sin reportar', () => {
      init(component, fixture);
      expect(component.showOfflineHostnames(0)).toBe(false);
      component.licenseRows.at(0).patchValue({ offlineDevices: 2 });
      expect(component.showOfflineHostnames(0)).toBe(true);
    });

    it('isUserLicense refleja el tipo de licencia', () => {
      init(component, fixture);
      expect(component.isUserLicense(0)).toBe(false); // Device
      expect(component.isUserLicense(1)).toBe(true);   // User
    });
  });

  describe('agregados (mismo cálculo que las señales de desvío)', () => {
    it('maxUsagePct / minUsagePct entre licencias', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 20 }); // 80%
      component.licenseRows.at(1).patchValue({ devicesInConsole: 5 });  // 50%
      expect(component.maxUsagePct()).toBe(80);
      expect(component.minUsagePct()).toBe(50);
    });

    it('maxUsagePct null si ninguna licencia tiene dato', () => {
      init(component, fixture);
      expect(component.maxUsagePct()).toBeNull();
    });

    it('totalOffline suma solo las licencias con dato', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ offlineDevices: 2 });
      expect(component.totalOffline()).toBe(2);
    });

    it('totalOffline null si ninguna licencia cargó el dato', () => {
      init(component, fixture);
      expect(component.totalOffline()).toBeNull();
    });
  });

  describe('expiry', () => {
    it('formatea la fecha de vencimiento DD/MM/YYYY', () => {
      init(component, fixture);
      expect(component.expiryLabel(LICENSES[0])).toBe('vence 15/03/2027');
    });

    it('sin fecha → etiqueta neutra', () => {
      const noExp: SecurityLicense[] = [{ ...LICENSES[0], expiresAt: null }];
      init(component, fixture, noExp);
      expect(component.expiryLabel(noExp[0])).toBe('sin vencimiento');
      expect(component.expiryClass(noExp[0])).toBe('badge--neutral');
    });

    it('fecha pasada → crit', () => {
      const past: SecurityLicense = { ...LICENSES[0], expiresAt: '2000-01-01' };
      expect(component.expiryClass(past)).toBe('badge--crit');
    });

    it('fecha lejana → neutral', () => {
      const far: SecurityLicense = { ...LICENSES[0], expiresAt: '2099-01-01' };
      expect(component.expiryClass(far)).toBe('badge--neutral');
    });
  });

  describe('existingPayload patch', () => {
    it('parchea conteos por infradocSoftwareId', () => {
      const payload: AvControlPayload = {
        type: 'AV_CONTROL',
        licenses: [
          { infradocSoftwareId: 12, productName: 'Trend Micro Worry-Free', licenseType: 'User', seats: 10,
            devicesInConsole: 6, offlineDevices: 0, offlineHostnames: null, decommissionedRemoved: 0,
            outdatedDevices: 3, quarantineCleaned: 2 },
        ],
        notes: 'revisar gerencia',
      };
      init(component, fixture, LICENSES, payload);
      // índice 1 = Trend (id 12)
      expect(component.licenseRows.at(1).get('devicesInConsole')?.value).toBe(6);
      expect(component.licenseRows.at(1).get('outdatedDevices')?.value).toBe(3);
      expect(component.licenseRows.at(1).get('quarantineCleaned')?.value).toBe(2);
      expect(component.form.get('notes')?.value).toBe('revisar gerencia');
    });

    it('ignora entradas del payload cuya licencia ya no existe en InfraDoc', () => {
      const payload: AvControlPayload = {
        type: 'AV_CONTROL',
        licenses: [
          { infradocSoftwareId: 999, productName: 'Licencia vieja', licenseType: null, seats: null,
            devicesInConsole: 5, offlineDevices: null, offlineHostnames: null, decommissionedRemoved: null,
            outdatedDevices: null, quarantineCleaned: null },
        ],
      };
      init(component, fixture, LICENSES, payload);
      expect(component.licenseRows.length).toBe(2);
      expect(component.licenseRows.at(0).get('devicesInConsole')?.value).toBeNull();
    });
  });

  describe('readOnly', () => {
    it('deshabilita el formulario cuando readOnly es true', () => {
      component.licenses = LICENSES;
      component.readOnly = true;
      component.ngOnChanges({ licenses: new SimpleChange(undefined, LICENSES, true) });
      fixture.detectChanges();
      expect(component.form.disabled).toBe(true);
    });

    it('form habilitado cuando readOnly es false', () => {
      init(component, fixture);
      expect(component.form.disabled).toBe(false);
    });
  });

  describe('buildPayload', () => {
    it('una entrada por licencia con snapshot de InfraDoc', () => {
      init(component, fixture);
      const payload = component.buildPayload();
      expect(payload.type).toBe('AV_CONTROL');
      expect(payload.licenses.length).toBe(2);
      expect(payload.licenses[0].infradocSoftwareId).toBe(7);
      expect(payload.licenses[0].productName).toBe('Kaspersky Endpoint Security');
      expect(payload.licenses[0].licenseType).toBe('Device');
      expect(payload.licenses[0].seats).toBe(25);
    });

    it('normaliza conteos: vacío → null, entero válido se conserva', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 27, offlineDevices: null, quarantineCleaned: 12 });
      const payload = component.buildPayload();
      expect(payload.licenses[0].devicesInConsole).toBe(27);
      expect(payload.licenses[0].offlineDevices).toBeNull();
      expect(payload.licenses[0].quarantineCleaned).toBe(12);
    });

    it('textos vacíos → null', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ offlineHostnames: '   ' });
      const payload = component.buildPayload();
      expect(payload.licenses[0].offlineHostnames).toBeNull();
    });

    it('notes undefined cuando está vacío', () => {
      init(component, fixture);
      component.form.patchValue({ notes: '  ' });
      expect(component.buildPayload().notes).toBeUndefined();
    });

    it('funciona aunque el form esté deshabilitado (readOnly)', () => {
      component.licenses = LICENSES;
      component.readOnly = true;
      component.ngOnChanges({ licenses: new SimpleChange(undefined, LICENSES, true) });
      fixture.detectChanges();
      const payload = component.buildPayload();
      expect(payload.licenses.length).toBe(2);
    });
  });

  describe('salidas', () => {
    it('submit emite requestComplete con el payload', () => {
      init(component, fixture);
      const emitted: AvControlPayload[] = [];
      component.requestComplete.subscribe(p => emitted.push(p));
      component.submit();
      expect(emitted.length).toBe(1);
      expect(emitted[0].type).toBe('AV_CONTROL');
    });

    it('save emite requestSave con el payload', () => {
      init(component, fixture);
      const emitted: AvControlPayload[] = [];
      component.requestSave.subscribe(p => emitted.push(p));
      component.save();
      expect(emitted.length).toBe(1);
    });

    it('submitNotDone emite requestNotDone', () => {
      init(component, fixture);
      let emitted = false;
      component.requestNotDone.subscribe(() => { emitted = true; });
      component.submitNotDone();
      expect(emitted).toBe(true);
    });
  });

  describe('cardHealth', () => {
    it('crit si el uso supera el 100%', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 30 }); // 120% sobre 25
      expect(component.cardHealth(0)).toBe('crit');
    });
    it('warn si hay equipos sin reportar', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ offlineDevices: 2 });
      expect(component.cardHealth(0)).toBe('warn');
    });
    it('warn si hay equipos desactualizados', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ outdatedDevices: 1 });
      expect(component.cardHealth(0)).toBe('warn');
    });
    it('crit gana sobre warn', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 30, offlineDevices: 2 });
      expect(component.cardHealth(0)).toBe('crit');
    });
    it('ok sin desvíos', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 20, offlineDevices: 0, outdatedDevices: 0 }); // 80%
      expect(component.cardHealth(0)).toBe('ok');
    });
    it('ok (sin datos) con la fila vacía', () => {
      init(component, fixture);
      expect(component.cardHealth(0)).toBe('ok');
    });
  });

  describe('badge de estado', () => {
    it('badge--neutral / "Sin datos" con la fila vacía', () => {
      init(component, fixture);
      expect(component.statusBadgeClass(0)).toBe('badge--neutral');
      expect(component.statusBadgeLabel(0)).toBe('Sin datos');
    });
    it('badge--crit / "Crítico" ante uso excedido', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 30 });
      expect(component.statusBadgeClass(0)).toBe('badge--crit');
      expect(component.statusBadgeLabel(0)).toBe('Crítico');
    });
    it('badge--warn / "Revisar" ante equipos desactualizados', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ outdatedDevices: 1 });
      expect(component.statusBadgeClass(0)).toBe('badge--warn');
      expect(component.statusBadgeLabel(0)).toBe('Revisar');
    });
    it('badge--ok / "OK" sin desvíos', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ devicesInConsole: 20, offlineDevices: 0, outdatedDevices: 0 });
      expect(component.statusBadgeClass(0)).toBe('badge--ok');
      expect(component.statusBadgeLabel(0)).toBe('OK');
    });
    it('conserva salud y badge con el form deshabilitado (readOnly)', () => {
      init(component, fixture);
      component.licenseRows.at(0).patchValue({ outdatedDevices: 1 });
      component.readOnly = true;
      component.ngOnChanges({ readOnly: new SimpleChange(false, true, false) });
      expect(component.form.disabled).toBe(true);
      expect(component.cardHealth(0)).toBe('warn');
      expect(component.statusBadgeLabel(0)).toBe('Revisar');
    });
  });
});
