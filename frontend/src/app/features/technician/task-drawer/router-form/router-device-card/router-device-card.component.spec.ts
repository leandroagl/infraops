import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { RouterDeviceCardComponent } from './router-device-card.component';
import { InfraAsset } from '../../../../../core/models/infradoc.models';

const mockDevice: InfraAsset = {
  assetId: 1, name: 'RT-Central', ip: '192.168.0.1',
  bmcIp: null, bmcType: null, os: null, make: 'MikroTik', model: 'RB4011',
  uri1: null, uri2: null,
};

const makeGroup = () => new FormGroup({
  firmware: new FormControl<string | null>(null),
  firmwareVersion: new FormControl(''),
  backup: new FormControl<string | null>(null),
  vpnDisabledUsers: new FormControl<string | null>(null),
  natOpenNoAddressList: new FormControl<string | null>(null),
  dualIsp: new FormControl<string | null>(null),
});

describe('RouterDeviceCardComponent', () => {
  let component: RouterDeviceCardComponent;
  let fixture: ComponentFixture<RouterDeviceCardComponent>;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';

  const render = (o: Partial<RouterDeviceCardComponent> = {}) => {
    Object.assign(component, o);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [RouterDeviceCardComponent],
      imports: [ReactiveFormsModule, NoopAnimationsModule, MatFormFieldModule, MatInputModule, MatButtonToggleModule],
    }).compileComponents();

    fixture = TestBed.createComponent(RouterDeviceCardComponent);
    component = fixture.componentInstance;
    component.device = mockDevice;
    component.group = makeGroup();
    component.kind = 'mikrotik';
  });

  it('muestra nombre e IP del equipo', () => {
    render();
    expect(text()).toContain('RT-Central');
    expect(text()).toContain('192.168.0.1');
  });

  it('IP null → —', () => {
    render({ device: { ...mockDevice, ip: null } });
    expect(text()).toContain('—');
  });

  it('MikroTik: 5 ítems con "dónde mirar"', () => {
    render();
    expect(el().querySelectorAll('.ck-item').length).toBe(5);
    expect(text()).toContain('PPP → Secrets');
    expect(text()).not.toContain('no aplican');
  });

  it('UniFi: 3 ítems + línea de no aplica, sin ayudas de MikroTik', () => {
    render({ kind: 'unifi' });
    expect(el().querySelectorAll('.ck-item').length).toBe(3);
    expect(text()).toContain('VRRP, usuarios VPN y NAT no aplican');
    expect(text()).not.toContain('System → Packages');
  });

  it('Otro: 3 ítems sin línea de UniFi', () => {
    render({ kind: 'other' });
    expect(el().querySelectorAll('.ck-item').length).toBe(3);
    expect(text()).not.toContain('no aplican');
  });

  it('Pendiente en firmware → recordatorio de ticket', () => {
    render();
    component.group.patchValue({ firmware: 'pending' });
    fixture.detectChanges();
    expect(el().querySelectorAll('.ck-item')[0].textContent).toContain('ticket en Odoo');
  });

  it('Versión instalada solo si "Actualizado"', () => {
    render();
    expect(el().querySelector('mat-form-field')).toBeNull();
    component.group.patchValue({ firmware: 'updated' });
    fixture.detectChanges();
    expect(el().querySelector('mat-form-field')).not.toBeNull();
  });

  it('solo lectura oculta las ayudas', () => {
    render({ readOnly: true });
    expect(text()).not.toContain('PPP → Secrets');
  });
});
