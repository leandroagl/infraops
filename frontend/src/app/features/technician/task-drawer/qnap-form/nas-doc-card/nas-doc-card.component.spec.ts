import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { NasDoc } from '../../../../../core/models/nas-doc.models';
import { NasDocCheckEntry } from '../../../../../core/models/maintenance-log.models';
import { DocCardShellComponent } from '../../../../../shared/components/doc-card-shell/doc-card-shell.component';
import { buildNasDocCheckEntry, NasDocCardComponent } from './nas-doc-card.component';

const makeDoc = (o: Partial<NasDoc> = {}): NasDoc => ({
  assetId: 7, name: 'NAS-ACME', make: 'QNAP', model: 'TS-464', serial: 'Q238I12345', os: 'QTS 5.2',
  purchaseDate: '2022-01-10', driveBays: 4, drives: 4, drivesText: '4', rawTb: null, usableTb: 10.9, raid: 'RAID 5', ports: 2,
  ip: '192.168.1.20', mac: '24:5E:BE:0A:11:22', networkName: 'LAN', url: 'nas.ddns.net:808',
  missing: [], errors: [], warnings: [],
  infradocUrl: 'https://doc/agent/asset.php?client_id=3&asset_id=7',
  ...o,
});

describe('buildNasDocCheckEntry', () => {
  it('copia claves y códigos, sin valores de la ficha', () => {
    const doc = makeDoc({ missing: ['mac'], errors: ['DRIVES_EXCEED_BAYS'], warnings: ['URL_PORT_CONVENTION'] });
    expect(buildNasDocCheckEntry(doc, null, '2026-12-06T10:00:00Z')).toEqual({
      assetId: 7, hostName: 'NAS-ACME', missing: ['mac'], errors: ['DRIVES_EXCEED_BAYS'],
      warnings: ['URL_PORT_CONVENTION'], checkedAt: '2026-12-06T10:00:00Z',
    });
  });

  it('guarda el probe sin ms ni error', () => {
    const entry = buildNasDocCheckEntry(makeDoc(), { assetId: 7, port: 808, reachable: false, ms: null, error: 'timeout' }, 'x');
    expect(entry.probe).toEqual({ port: 808, reachable: false });
  });
});

describe('NasDocCardComponent', () => {
  let fixture: ComponentFixture<NasDocCardComponent>;
  let component: NasDocCardComponent;
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const probeBtn = () => (fixture.nativeElement as HTMLElement).querySelector('.fi-probe-btn') as HTMLButtonElement | null;

  const render = (inputs: Partial<NasDocCardComponent>) => {
    Object.assign(component, inputs);
    component.ngOnChanges({ doc: {} as never, saved: {} as never });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [NasDocCardComponent, DocCardShellComponent],
      imports: [NoopAnimationsModule, MatButtonModule],
    }).compileComponents();
    fixture = TestBed.createComponent(NasDocCardComponent);
    component = fixture.componentInstance;
  });

  it('doc con 3 faltantes: chip y arranca expandida', () => {
    render({ doc: makeDoc({ missing: ['purchaseDate', 'mac', 'ports'], purchaseDate: null, mac: null, ports: null }) });
    expect(text()).toContain('doc incompleta · 3');
    expect(component.expanded).toBeTrue();
    expect(text()).toContain('falta');
  });

  it('doc completa arranca colapsada', () => {
    render({ doc: makeDoc() });
    expect(component.expanded).toBeFalse();
    expect(text()).toContain('doc completa');
  });

  it('DRIVES_EXCEED_BAYS muestra el error y suma al chip', () => {
    render({ doc: makeDoc({ driveBays: 2, drives: 4, errors: ['DRIVES_EXCEED_BAYS'] }) });
    expect(text()).toContain('4 discos en 2 bahías');
    expect(text()).toContain('doc incompleta · 1');
  });

  it('discos como texto de InfraDoc y capacidad bruta informativa', () => {
    render({ doc: makeDoc({ drives: 2, drivesText: '2 x 1.8 TB', rawTb: 3.6, usableTb: 3.4 }) });
    component.expanded = true;
    fixture.detectChanges();
    expect(text()).toContain('2 x 1.8 TB');
    expect(text()).toContain('Bruto');
    expect(text()).toContain('3.6 TB');
  });

  it('URL_PORT_CONVENTION avisa sin sumar al chip', () => {
    render({ doc: makeDoc({ url: 'nas.ddns.net:8080', warnings: ['URL_PORT_CONVENTION'] }) });
    component.expanded = true;
    fixture.detectChanges();
    expect(text()).toContain('Puerto 8080 fuera de convención (NAS: 808–809)');
    expect(text()).toContain('doc completa');
  });

  it('sin URL el botón Probar acceso queda deshabilitado', () => {
    render({ doc: makeDoc({ url: null, missing: ['url'] }) });
    expect(probeBtn()!.disabled).toBeTrue();
  });

  it('con URL, click en Probar acceso emite probeRequested', () => {
    render({ doc: makeDoc({ missing: ['mac'], mac: null }) });
    const spy = jasmine.createSpy('probe');
    component.probeRequested.subscribe(spy);
    probeBtn()!.click();
    expect(spy).toHaveBeenCalled();
  });

  it('muestra el resultado del probe', () => {
    render({ doc: makeDoc({ missing: ['mac'], mac: null }), probe: { assetId: 7, port: 808, reachable: true, ms: 310 } });
    expect(text()).toContain('responde');
    expect(text()).toContain('310 ms');
  });

  it('solo lectura: etiquetas guardadas y resultado del probe', () => {
    const saved: NasDocCheckEntry = {
      assetId: 7, hostName: 'NAS-ACME', missing: ['purchaseDate', 'mac', 'network'], errors: ['DRIVES_EXCEED_BAYS'],
      warnings: [], probe: { port: 808, reachable: true }, checkedAt: '2026-12-04T16:20:00Z',
    };
    render({ readOnly: true, saved });
    expect(text()).toContain('Solo lectura');
    expect(text()).toContain('Compra');
    expect(text()).toContain('MAC');
    expect(text()).toContain('Red vinculada');
    expect(text()).toContain('Discos > bahías');
    expect(text()).toContain(':808 responde');
    expect(text()).toContain('doc incompleta · 4');
  });

  it('error de carga', () => {
    render({ loadError: true, hostName: 'NAS-ACME' });
    expect(text()).toContain('No se pudo leer InfraDoc');
  });
});
