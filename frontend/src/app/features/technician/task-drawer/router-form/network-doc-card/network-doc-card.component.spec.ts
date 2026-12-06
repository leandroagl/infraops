import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { NetworkRow, RouterDoc } from '../../../../../core/models/router-doc.models';
import { RouterDocCheck } from '../../../../../core/models/maintenance-log.models';
import { DocCardShellComponent } from '../../../../../shared/components/doc-card-shell/doc-card-shell.component';
import { NetworkDocCardComponent } from './network-doc-card.component';

const row = (o: Partial<NetworkRow> = {}): NetworkRow => ({
  id: 1, name: 'LAN', type: 'LAN', cidr: '192.168.10.0/24', vlan: null, subnet: '255.255.255.0',
  gateway: '192.168.10.1', dhcpRange: '192.168.10.100-192.168.10.200', dns: '192.168.10.5',
  gatewayIsRouter: false, ...o,
});

const makeDoc = (o: Partial<RouterDoc> = {}): RouterDoc => ({
  routers: [], haPairs: [],
  networks: [
    { locationId: 3, locationName: 'Sede Central', networks: [row(), row({ id: 2, name: 'Cámaras', cidr: '192.168.20.0/24', subnet: '255.255.255.128' })] },
    { locationId: 4, locationName: 'Sucursal Norte', networks: [row({ id: 5, gatewayIsRouter: true })] },
  ],
  networkMissing: [], networkErrors: [], networkWarnings: [], networkLoadError: false,
  ...o,
});

describe('NetworkDocCardComponent', () => {
  let fixture: ComponentFixture<NetworkDocCardComponent>;
  let component: NetworkDocCardComponent;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';

  const render = (inputs: Partial<NetworkDocCardComponent>) => {
    Object.assign(component, inputs);
    component.ngOnChanges({ doc: {} as never, saved: {} as never });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [NetworkDocCardComponent, DocCardShellComponent],
      imports: [NoopAnimationsModule, MatButtonModule, MatTableModule],
    }).compileComponents();
    fixture = TestBed.createComponent(NetworkDocCardComponent);
    component = fixture.componentInstance;
  });

  it('título con redes y sedes; una tabla por sede', () => {
    render({ doc: makeDoc({ networkMissing: [{ key: 'net:1:dns', label: 'LAN · DNS' }] }) });

    expect(text()).toContain('3 redes · 2 sedes');
    expect(el().querySelectorAll('table').length).toBe(2);
    expect(text()).toContain('Sede Central');
    expect(text()).toContain('Sucursal Norte');
  });

  it('completa: "doc completa" y arranca colapsada', () => {
    render({ doc: makeDoc() });

    expect(text()).toContain('doc completa');
    expect(component.expanded).toBe(false);
    expect(el().querySelector('table')).toBeNull();
  });

  it('MASK_MISMATCH: etiqueta en errores, chip con faltantes + errores, celda en rojo', () => {
    render({
      doc: makeDoc({
        networkMissing: [{ key: 'net:2:dns', label: 'Cámaras · DNS' }],
        networkErrors: [{ code: 'MASK_MISMATCH', key: 'MASK_MISMATCH:net:2', label: 'Cámaras · máscara ≠ CIDR', locationId: 3, networkIds: [2] }],
      }),
    });

    expect(text()).toContain('doc incompleta · 2');
    expect(el().querySelector('.fi-errs')!.textContent).toContain('máscara');
    expect(el().querySelectorAll('.cell-bad').length).toBe(1);
    expect(el().querySelector('.cell-miss')!.textContent).toContain('falta');
  });

  it('IP_DUPLICATE en vivo muestra la IP', () => {
    render({
      doc: makeDoc({
        networkErrors: [{
          code: 'IP_DUPLICATE', key: 'IP_DUPLICATE:loc:3:1', label: 'IP repetida · Sede Central · Switch / DVR',
          locationId: 3, ip: '192.168.0.105', assetNames: ['Switch', 'DVR'],
        }],
      }),
    });

    expect(el().querySelector('.fi-errs')!.textContent).toContain('192.168.0.105');
  });

  it('gateway del router en verde', () => {
    render({ doc: makeDoc({ networkMissing: [{ key: 'wan', label: 'WAN / Modem-ONT' }] }) });
    expect(el().querySelectorAll('.cell-gw-rt').length).toBe(1);
  });

  it('avisos en fi-notes', () => {
    render({
      doc: makeDoc({
        networkMissing: [{ key: 'wan', label: 'WAN / Modem-ONT' }],
        networkWarnings: [{ code: 'LAN_NO_DHCP', key: 'LAN_NO_DHCP:net:2', label: 'Cámaras · LAN sin DHCP', locationId: 3 }],
      }),
    });
    expect(el().querySelector('.fi-notes')!.textContent).toContain('Cámaras · LAN sin DHCP');
  });

  it('WAN faltante se muestra', () => {
    render({ doc: makeDoc({ networkMissing: [{ key: 'wan', label: 'WAN / Modem-ONT' }] }) });
    expect(text()).toContain('documentar red WAN o Modem/ONT');
  });

  it('loadError → "No se pudo leer", sin chip', () => {
    render({ loadError: true });
    expect(text()).toContain('No se pudo leer las redes de InfraDoc');
    expect(text()).not.toContain('doc completa');
    expect(text()).not.toContain('doc incompleta');
  });

  it('networkLoadError del DTO → igual que loadError', () => {
    render({ doc: makeDoc({ networkLoadError: true, networks: [] }) });
    expect(text()).toContain('No se pudo leer las redes de InfraDoc');
    expect(text()).not.toContain('doc completa');
  });

  it('solo lectura: chips con las etiquetas de red guardadas, sin las de routers', () => {
    const saved: RouterDocCheck = {
      missing: ['r:15:firmware', 'wan'],
      errors: ['NET_OVERLAP:net:1-2', 'HA_SAME_IP:15-16'],
      warnings: [],
      labels: {
        'r:15:firmware': 'RT · Firmware', wan: 'WAN / Modem-ONT',
        'NET_OVERLAP:net:1-2': 'Superpuestas · LAN / Default', 'HA_SAME_IP:15-16': 'Par HA · misma IP',
      },
      checkedAt: '2026-12-06T12:00:00Z',
    };
    render({ saved, readOnly: true });

    expect(text()).toContain('Solo lectura');
    expect(text()).toContain('doc incompleta · 2');
    expect(text()).toContain('WAN / Modem-ONT');
    expect(text()).toContain('Superpuestas · LAN / Default');
    expect(text()).not.toContain('RT · Firmware');
    expect(text()).not.toContain('Par HA · misma IP');
  });

  it('solo lectura con networkUnavailable: avisa que no se pudo leer, sin chip ni "sin faltantes"', () => {
    const saved: RouterDocCheck = {
      missing: ['r:15:ip'], errors: [], warnings: [], labels: { 'r:15:ip': 'RT · IP' },
      checkedAt: '2026-12-06T12:00:00Z', networkUnavailable: true,
    };
    render({ saved, readOnly: true });

    expect(text()).toContain('No se pudo leer las redes al cerrar');
    expect(text()).not.toContain('sin faltantes');
    expect(text()).not.toContain('doc completa');
    expect(text()).not.toContain('doc incompleta');
  });
});
