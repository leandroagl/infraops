import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { PrtgItemDetailComponent } from './prtg-item-detail.component';
import { CardShellComponent } from '../../../../shared/components/card-shell/card-shell.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { MonitoringService } from '../../../../core/services/monitoring.service';
import { MonitoringStore } from '../../../../core/services/monitoring-store.service';
import { PrtgService } from '../../../../core/services/prtg.service';
import { MonitoringItem, PrtgItemDetail } from '../../../../core/models/monitoring.models';

const baseDetail: PrtgItemDetail = {
  kind: 'PRTG', level: 'sensor', probeObjid: 1, probeName: 'Probe Casa Central', deviceObjid: 2, deviceName: 'SW-Core',
  sensorObjid: 3, sensorName: 'Ping', group: 'Red', message: 'Sin respuesta', lastValue: '12 ms',
  prtgUrl: 'https://prtg/sensor.htm?id=3', acknowledged: false, muted: false, absorbed: [], absorbedItemIds: [],
  state: 'ACTIVE', recoveredAt: null,
};

function makeItem(detail: Partial<PrtgItemDetail> = {}, o: Partial<MonitoringItem> = {}): MonitoringItem {
  return {
    id: 'PRTG:c1:sensor:3', source: 'PRTG', signalKey: 'prtg.sensor_down', provider: 'PRTG', severity: 'CRIT',
    clientId: 'c1', clientName: 'Acme', title: 'Ping caído', subtitle: 'SW-Core', count: 1, since: null, odooTicketId: null,
    detail: { ...baseDetail, ...detail }, ...o,
  };
}

describe('PrtgItemDetailComponent', () => {
  let fixture: ComponentFixture<PrtgItemDetailComponent>;
  let role = 'ADMIN';
  let service: jasmine.SpyObj<MonitoringService>;
  let store: jasmine.SpyObj<MonitoringStore>;
  let toast: jasmine.SpyObj<ToastService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let prtg: jasmine.SpyObj<PrtgService>;
  const el = (): HTMLElement => fixture.nativeElement;
  const muteBtn = (): HTMLButtonElement | null => el().querySelector('[data-testid="mute-sensor"]');
  const unmuteBtn = (): HTMLButtonElement | null => el().querySelector('[data-testid="unmute-sensor"]');

  function render(item: MonitoringItem): void {
    fixture = TestBed.createComponent(PrtgItemDetailComponent);
    fixture.componentInstance.item = item;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    role = 'ADMIN';
    service = jasmine.createSpyObj('MonitoringService', ['mutePrtgSensor']);
    service.mutePrtgSensor.and.returnValue(of(undefined));
    store = jasmine.createSpyObj('MonitoringStore', ['setMuted']);
    toast = jasmine.createSpyObj('ToastService', ['ok', 'error']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    prtg = jasmine.createSpyObj('PrtgService', ['deleteMute']);
    prtg.deleteMute.and.returnValue(of(undefined));
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
    await TestBed.configureTestingModule({
      declarations: [PrtgItemDetailComponent, CardShellComponent],
      imports: [NoopAnimationsModule, MatButtonModule],
      providers: [
        { provide: MonitoringService, useValue: service },
        { provide: MonitoringStore, useValue: store },
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: dialog },
        { provide: PrtgService, useValue: prtg },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role }) } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  it('muestra probe, equipo, sensor, mensaje y valor', () => {
    render(makeItem());
    const text = el().textContent ?? '';
    for (const t of ['Probe Casa Central', 'SW-Core', 'Ping', 'Sin respuesta', '12 ms']) expect(text).toContain(t);
  });

  it('link "Ver en PRTG" solo si hay URL', () => {
    render(makeItem());
    const a = el().querySelector('a[data-testid="prtg-link"]') as HTMLAnchorElement;
    expect(a.href).toBe('https://prtg/sensor.htm?id=3');
    expect(a.textContent).toContain('Ver en PRTG');
    render(makeItem({ prtgUrl: null }));
    expect(el().querySelector('a[data-testid="prtg-link"]')).toBeNull();
  });

  it('lista las alarmas absorbidas', () => {
    render(makeItem({
      level: 'device',
      absorbed: [
        { sensorName: 'HTTP', deviceName: 'SW-Core', severity: 'WARN', message: 'lento' },
        { sensorName: 'SNMP', deviceName: 'SW-Core', severity: 'CRIT', message: 'caído' },
      ],
    }));
    const rows = el().querySelectorAll('[data-testid="absorbed-row"]');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('HTTP');
    expect(rows[1].textContent).toContain('caído');
  });

  describe('estado del ticket', () => {
    it('RECOVERED → "Recuperado · ticket abierto"', () => {
      render(makeItem({ state: 'RECOVERED' }, { severity: 'OK', odooTicketId: 5 }));
      expect(el().querySelector('[data-testid="prtg-state"]')?.textContent?.trim()).toBe('Recuperado · ticket abierto');
    });
    it('TICKET_CLOSED → "Ticket cerrado · sigue en alarma"', () => {
      render(makeItem({ state: 'TICKET_CLOSED' }));
      expect(el().querySelector('[data-testid="prtg-state"]')?.textContent?.trim()).toBe('Ticket cerrado · sigue en alarma');
    });
    it('ACTIVE no muestra chip de estado', () => {
      render(makeItem());
      expect(el().querySelector('[data-testid="prtg-state"]')).toBeNull();
    });
    it('reconocido y silenciado se avisan', () => {
      render(makeItem({ acknowledged: true, muted: true }));
      expect(el().querySelector('[data-testid="prtg-ack"]')).not.toBeNull();
      expect(el().querySelector('[data-testid="prtg-muted"]')).not.toBeNull();
    });
  });

  describe('Silenciar sensor', () => {
    it('visible para ADMIN y TL con sensorObjid', () => {
      render(makeItem());
      expect(muteBtn()).not.toBeNull();
      role = 'TL';
      render(makeItem());
      expect(muteBtn()).not.toBeNull();
    });
    it('oculto para otros roles', () => {
      for (const r of ['TECHNICIAN', 'COORDINATOR']) {
        role = r;
        render(makeItem());
        expect(muteBtn()).toBeNull();
      }
    });
    it('oculto sin sensorObjid (equipo/probe) o si ya está silenciado', () => {
      render(makeItem({ level: 'device', sensorObjid: null, sensorName: null }));
      expect(muteBtn()).toBeNull();
      render(makeItem({ muted: true }));
      expect(muteBtn()).toBeNull();
    });
    it('confirma con ConfirmDialog warn, llama al endpoint, marca local y avisa', () => {
      render(makeItem());
      muteBtn()!.click();
      const cfg = dialog.open.calls.mostRecent().args;
      expect(cfg[0]).toBe(ConfirmDialogComponent);
      expect((cfg[1] as { data: { intent: string } }).data.intent).toBe('warn');
      expect(service.mutePrtgSensor).toHaveBeenCalledWith({ sensorObjid: 3, sensorName: 'Ping', deviceName: 'SW-Core' });
      expect(store.setMuted).toHaveBeenCalledWith('PRTG:c1:sensor:3');
      expect(toast.ok).toHaveBeenCalled();
    });
    it('el diálogo aclara que sigue visible sin tickets y cómo deshacerlo', () => {
      render(makeItem());
      muteBtn()!.click();
      const msg = (dialog.open.calls.mostRecent().args[1] as { data: { message: string } }).data.message;
      expect(msg).toContain('sigue visible en Monitoreo');
      expect(msg).toContain('no abre tickets');
      expect(msg).toContain('Quitar silencio');
      expect(msg).toContain('Admin → PRTG');
    });
    it('si se cancela no llama al endpoint', () => {
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
      render(makeItem());
      muteBtn()!.click();
      expect(service.mutePrtgSensor).not.toHaveBeenCalled();
      expect(store.setMuted).not.toHaveBeenCalled();
    });
    it('si el endpoint falla muestra el error y no marca nada', () => {
      service.mutePrtgSensor.and.returnValue(throwError(() => ({ error: { message: 'nope' } })));
      render(makeItem());
      muteBtn()!.click();
      expect(toast.error).toHaveBeenCalledWith('nope');
      expect(store.setMuted).not.toHaveBeenCalled();
    });
  });
  describe('Quitar silencio', () => {
    it('visible para ADMIN y TL solo en sensores silenciados', () => {
      render(makeItem({ muted: true }));
      expect(unmuteBtn()).not.toBeNull();
      role = 'TL';
      render(makeItem({ muted: true }));
      expect(unmuteBtn()).not.toBeNull();
      render(makeItem());
      expect(unmuteBtn()).toBeNull();
    });
    it('oculto para otros roles y sin sensorObjid', () => {
      for (const r of ['TECHNICIAN', 'COORDINATOR']) {
        role = r;
        render(makeItem({ muted: true }));
        expect(unmuteBtn()).toBeNull();
      }
      role = 'ADMIN';
      render(makeItem({ muted: true, level: 'device', sensorObjid: null, sensorName: null }));
      expect(unmuteBtn()).toBeNull();
    });
    it('llama a DELETE /prtg/mutes/:sensorObjid, desmarca local y avisa', () => {
      render(makeItem({ muted: true }));
      unmuteBtn()!.click();
      expect(prtg.deleteMute).toHaveBeenCalledWith(3);
      expect(store.setMuted).toHaveBeenCalledWith('PRTG:c1:sensor:3', false);
      expect(toast.ok).toHaveBeenCalled();
    });
    it('si falla muestra el error y no desmarca', () => {
      prtg.deleteMute.and.returnValue(throwError(() => ({ error: { message: 'nope' } })));
      render(makeItem({ muted: true }));
      unmuteBtn()!.click();
      expect(toast.error).toHaveBeenCalledWith('nope');
      expect(store.setMuted).not.toHaveBeenCalled();
    });
  });
});
