import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { UpsAsset } from '../../../../../core/models/infradoc.models';
import { UpsDocCheckEntry } from '../../../../../core/models/maintenance-log.models';
import { CardShellComponent } from '../../../../../shared/components/card-shell/card-shell.component';
import { UpsDocCardComponent } from './ups-doc-card.component';

const makeUnit = (o: Partial<UpsAsset> = {}): UpsAsset => ({
  assetId: 20, name: 'UPS Rack Principal',
  make: 'APC', model: 'SMT1500', serial: 'AS1234', purchaseDate: '2024-01-10',
  va: 1500, watts: 900, outlets: 8,
  batteryInstalled: '2025-06-01', batteryReplace: '2028-06-01',
  ip: '192.168.1.50', mac: '00:11:22:33:44:55',
  missing: [], warnings: [],
  infradocUrl: 'https://doc.test/agent/asset.php?client_id=5&asset_id=20',
  ...o,
});

describe('UpsDocCardComponent', () => {
  let fixture: ComponentFixture<UpsDocCardComponent>;
  let component: UpsDocCardComponent;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';

  const render = (inputs: Partial<UpsDocCardComponent>) => {
    Object.assign(component, inputs);
    component.ngOnChanges({ unit: {} as never, saved: {} as never });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [UpsDocCardComponent, CardShellComponent],
      imports: [NoopAnimationsModule, MatButtonModule],
    }).compileComponents();
    fixture = TestBed.createComponent(UpsDocCardComponent);
    component = fixture.componentInstance;
  });

  it('completa: chip doc completa, arranca colapsada, estado ok', () => {
    render({ unit: makeUnit() });
    expect(text()).toContain('doc completa');
    expect(component.expanded).toBeFalse();
    expect(el().querySelector('.cs')!.classList).toContain('cs--ok');
  });

  it('con faltantes: chip con la cantidad, arranca expandida y marca "falta"', () => {
    render({ unit: makeUnit({ mac: null, serial: null, missing: ['mac', 'serial'] }) });
    expect(text()).toContain('doc incompleta · 2');
    expect(component.expanded).toBeTrue();
    expect(el().querySelectorAll('.kv-v.miss').length).toBe(2);
    expect(el().querySelector('.cs')!.classList).toContain('cs--warn');
  });

  it('muestra los valores de la ficha con fechas dd/mm/aaaa', () => {
    render({ unit: makeUnit({ missing: ['mac'] }) });
    expect(text()).toContain('AS1234');
    expect(text()).toContain('1500 VA');
    expect(text()).toContain('900 W');
    expect(text()).toContain('01/06/2025');
    expect(text()).toContain('01/06/2028');
    expect(text()).toContain('192.168.1.50');
  });

  it('subtítulo con marca y modelo; marca falta si no está', () => {
    render({ unit: makeUnit({ make: null, missing: ['make'] }) });
    const sub = el().querySelector('.fi-sub')!.textContent!;
    expect(sub).toContain('Marca falta');
    expect(sub).toContain('SMT1500');
  });

  it('aviso de reemplazo de batería vencido (no suma al chip)', () => {
    render({ unit: makeUnit({ warnings: ['BATTERY_REPLACE_DUE'] }) });
    component.expanded = true;
    fixture.detectChanges();
    expect(text()).toContain('Reemplazo de batería vencido');
    expect(text()).toContain('doc completa');
  });

  it('link a InfraDoc', () => {
    render({ unit: makeUnit({ missing: ['mac'] }) });
    const a = el().querySelector('a.fi-link') as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('https://doc.test/agent/asset.php?client_id=5&asset_id=20');
  });

  describe('solo lectura con docCheck guardado', () => {
    const saved: UpsDocCheckEntry = {
      assetId: 20, name: 'UPS Rack Principal', missing: ['mac'], warnings: ['BATTERY_REPLACE_DUE'],
      checkedAt: '2026-12-01T10:00:00Z',
    };

    it('usa los faltantes guardados, no los en vivo', () => {
      render({ unit: makeUnit({ missing: ['mac', 'serial', 'ip'] }), saved, readOnly: true });
      expect(text()).toContain('doc incompleta · 1');
      expect(text()).toContain('Registrado al cerrar');
      expect(el().querySelectorAll('.miss-chip').length).toBe(1);
      expect(text()).toContain('MAC');
      expect(text()).toContain('Reemplazo de batería vencido');
    });

    it('sin docCheck guardado (log viejo) no muestra chip', () => {
      render({ unit: makeUnit({ missing: ['mac'] }), saved: null, readOnly: true });
      expect(text()).not.toContain('doc incompleta');
      expect(text()).not.toContain('doc completa');
    });

    it('sin acciones en solo lectura', () => {
      render({ unit: makeUnit({ missing: ['mac'] }), readOnly: true });
      expect(el().querySelector('a.fi-link')).toBeNull();
    });
  });
});
