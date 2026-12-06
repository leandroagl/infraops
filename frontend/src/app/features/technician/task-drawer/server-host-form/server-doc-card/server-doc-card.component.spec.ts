import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ServerDoc } from '../../../../../core/models/server-doc.models';
import { DocCheckEntry } from '../../../../../core/models/maintenance-log.models';
import { buildDocCheckEntry, ServerDocCardComponent } from './server-doc-card.component';
import { DocCardShellComponent } from '../../../../../shared/components/doc-card-shell/doc-card-shell.component';

const makeDoc = (o: Partial<ServerDoc> = {}): ServerDoc => ({
  assetId: 2, name: 'host1.kemini', kind: 'esxi',
  make: 'Lenovo', model: 'SR650', os: 'VMware ESXi 7.0 U3', serial: 'J30A2F1K',
  cpu: '2x Xeon', ramGb: '128', storage: '4x 1.2TB',
  purchaseDate: '2021-03-10', warrantyExpire: '2026-03-10',
  primaryIp: '192.168.0.104', primaryIfaceName: 'vmk0', bmcIp: '192.168.0.105', bmcType: 'xClarity',
  vmwareUrl: { url: 'https://x:344', port: 344 }, bmcUrl: { url: 'https://x:694', port: 694 },
  linkedVms: ['SQL02'], missing: [], warnings: [],
  infradocUrl: 'https://doc/agent/asset.php?client_id=2&asset_id=2',
  ...o,
});

describe('buildDocCheckEntry', () => {
  it('suma las VMs de ESXi sin documentar como faltantes vm:<nombre>', () => {
    const entry = buildDocCheckEntry(makeDoc({ missing: ['cpu'] }), ['SQL02', 'VEEAM-PROXY'], null, '2026-12-06T10:00:00Z');
    expect(entry).toEqual({
      hostId: 2, hostName: 'host1.kemini', missing: ['cpu', 'vm:VEEAM-PROXY'], warnings: [],
      checkedAt: '2026-12-06T10:00:00Z',
    });
  });

  it('agrega VM_NOT_IN_ESXI si hay VMs documentadas que no corren en el host', () => {
    const entry = buildDocCheckEntry(makeDoc({ linkedVms: ['SQL02', 'VIEJA'] }), ['SQL02'], null, 'x');
    expect(entry.warnings).toEqual(['VM_NOT_IN_ESXI']);
  });

  it('guarda probes sin ms ni error', () => {
    const entry = buildDocCheckEntry(makeDoc(), null,
      [{ kind: 'bmc', port: 694, reachable: false, ms: null, error: 'timeout' }], 'x');
    expect(entry.probes).toEqual([{ kind: 'bmc', port: 694, reachable: false }]);
  });
});

describe('ServerDocCardComponent', () => {
  let fixture: ComponentFixture<ServerDocCardComponent>;
  let component: ServerDocCardComponent;
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const q = (sel: string) => (fixture.nativeElement as HTMLElement).querySelector(sel) as HTMLElement | null;

  const render = (inputs: Partial<ServerDocCardComponent>) => {
    Object.assign(component, inputs);
    component.ngOnChanges({ doc: {} as never, saved: {} as never });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ServerDocCardComponent, DocCardShellComponent],
      imports: [NoopAnimationsModule, MatButtonModule, MatIconModule],
    }).compileComponents();
    fixture = TestBed.createComponent(ServerDocCardComponent);
    component = fixture.componentInstance;
  });

  it('con faltantes: chip con el conteo, arranca expandida y marca "falta"', () => {
    render({ doc: makeDoc({ cpu: null, ramGb: null, missing: ['cpu', 'ram'] }), esxiVmNames: ['SQL02', 'NUEVA'] });

    expect(text()).toContain('doc incompleta · 3');
    expect(component.expanded).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('.kv-v.miss').length).toBeGreaterThanOrEqual(2);
  });

  it('completa: chip "doc completa" y arranca colapsada', () => {
    render({ doc: makeDoc(), esxiVmNames: ['SQL02'] });

    expect(text()).toContain('doc completa');
    expect(component.expanded).toBe(false);
    expect(q('.fi-body')).toBeNull();
  });

  it('Windows: URL VMware y VMs "no aplica"', () => {
    render({ doc: makeDoc({ kind: 'windows', vmwareUrl: null, linkedVms: [], missing: ['serial'] }) });

    expect(text()).toContain('URL VMware: no aplica');
    expect(text()).toContain('no aplica (bare-metal)');
  });

  it('Hyper-V: muestra el chip Hyper-V', () => {
    render({ doc: makeDoc({ kind: 'hyperv', vmwareUrl: null, linkedVms: [], missing: ['linkedVms'] }) });

    expect(text()).toContain('Hyper-V');
  });

  it('sin control VMware pide ejecutarlo para comparar VMs', () => {
    render({ doc: makeDoc({ missing: ['cpu'] }), esxiVmNames: null });

    expect(text()).toContain('ejecutá el control VMware para comparar');
  });

  it('click en "Probar accesos" emite probe', () => {
    render({ doc: makeDoc({ missing: ['cpu'] }) });
    let emitted = false;
    component.probe.subscribe(() => (emitted = true));

    q('.fi-probe-btn')!.click();

    expect(emitted).toBe(true);
  });

  it('muestra "no responde · revisar NAT" y deshabilita el botón mientras prueba', () => {
    render({
      doc: makeDoc({ missing: ['cpu'] }),
      probes: [{ kind: 'bmc', port: 694, reachable: false, ms: null, error: 'timeout' }],
      probing: true,
    });

    expect(text()).toContain('no responde · revisar NAT');
    expect((q('.fi-probe-btn') as HTMLButtonElement).disabled).toBe(true);
  });

  it('avisos de orden y puerto fuera de convención', () => {
    render({
      doc: makeDoc({
        missing: ['cpu'], warnings: ['URL_ORDER', 'BMC_PORT_CONVENTION'],
        bmcUrl: { url: 'https://x:693', port: 693 },
      }),
    });

    expect(text()).toContain('URLs en orden invertido');
    expect(text()).toContain('Puerto BMC 693 fuera de convención');
  });

  it('solo lectura: muestra lo guardado, sin botón de probar', () => {
    const saved: DocCheckEntry = {
      hostId: 2, hostName: 'host1.kemini', missing: ['cpu', 'vm:SQL02'], warnings: ['URL_ORDER'],
      probes: [{ kind: 'bmc', port: 693, reachable: false }], checkedAt: '2026-12-04T16:20:00Z',
    };
    render({ saved, readOnly: true });

    expect(text()).toContain('Solo lectura');
    expect(text()).toContain('doc incompleta · 2');
    expect(text()).toContain('VM SQL02');
    expect(text()).toContain('BMC :693 no responde');
    expect(q('.fi-probe-btn')).toBeNull();
  });

  it('error de carga: avisa y entry es null', () => {
    render({ loadError: true, hostName: 'host1.kemini' });

    expect(text()).toContain('No se pudo leer InfraDoc');
    expect(component.entry).toBeNull();
  });

  it('sin ficha todavía (cargando): no muestra "doc completa" ni el chip', () => {
    render({ doc: null, hostName: 'host1.kemini' });

    expect(text()).toContain('Cargando ficha InfraDoc');
    expect(text()).not.toContain('doc completa');
    expect(q('.fi--ok')).toBeNull();
  });
});
