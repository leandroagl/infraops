import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { QnapDeviceCardComponent } from './qnap-device-card.component';
import { CardShellComponent } from '../../../../../shared/components/card-shell/card-shell.component';
import { InfraAsset } from '../../../../../core/models/infradoc.models';

const mockDevice: InfraAsset = {
  assetId: 1, name: 'QNAP TS-219P+', ip: '192.168.0.1',
  bmcIp: null, bmcType: null, os: null, make: 'QNAP', model: 'TS-219P+',
  uri1: null, uri2: null,
};

function makeGroup(fb: FormBuilder) {
  return fb.group({
    diskCount:          [4],
    totalSpaceGB:       [4],
    totalSpaceUnit:     ['TB'],
    usedSpaceGB:        [1.8],
    usedSpaceUnit:      ['TB'],
    disksWithError:     [[]],
    raidStatus:         ['ok'],
    firmwareVersion:    ['5.1.0.2566'],
    firmwareUpdated:    [false],
    firmwareNewVersion: [''],
  });
}

describe('QnapDeviceCardComponent', () => {
  let component: QnapDeviceCardComponent;
  let fixture: ComponentFixture<QnapDeviceCardComponent>;
  let fb: FormBuilder;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [QnapDeviceCardComponent, CardShellComponent],
      imports: [
        ReactiveFormsModule, CommonModule, NoopAnimationsModule,
        MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule,
      ],
    }).compileComponents();

    fb = TestBed.inject(FormBuilder);
    fixture = TestBed.createComponent(QnapDeviceCardComponent);
    component = fixture.componentInstance;
    component.device = mockDevice;
    component.group = makeGroup(fb);
    fixture.detectChanges();
  });

  describe('card-shell', () => {
    const shell = () => (fixture.nativeElement as HTMLElement).querySelector('app-card-shell .cs') as HTMLElement;

    it('usa el formato común de card con nombre e IP, sin colapsar', () => {
      expect(shell()).toBeTruthy();
      expect(shell().querySelector('.cs-name')?.textContent).toContain('QNAP TS-219P+');
      expect(shell().querySelector('.cs-title')?.textContent).toContain('192.168.0.1');
      expect(shell().querySelector('.cs-toggle')).toBeNull();
      expect(shell().querySelector('.qdc-body')).toBeTruthy();
    });

    it('el estado de la card sigue a cardHealth', () => {
      expect(shell().classList).toContain('cs--ok');
      component.group.patchValue({ raidStatus: 'failed' });
      fixture.detectChanges();
      expect(shell().classList).toContain('cs--crit');
    });
  });

  describe('spaceRatio', () => {
    it('computes ratio as percentage of used/total in same unit', () => {
      component.group.patchValue({ totalSpaceGB: 4, totalSpaceUnit: 'TB', usedSpaceGB: 2, usedSpaceUnit: 'TB' });
      expect(component.spaceRatio).toBe(50);
    });

    it('converts TB to GB for cross-unit comparison', () => {
      component.group.patchValue({ totalSpaceGB: 1, totalSpaceUnit: 'TB', usedSpaceGB: 512, usedSpaceUnit: 'GB' });
      expect(component.spaceRatio).toBe(50);
    });

    it('returns 0 when total is 0', () => {
      component.group.patchValue({ totalSpaceGB: 0, usedSpaceGB: 100 });
      expect(component.spaceRatio).toBe(0);
    });
  });

  describe('cardHealth', () => {
    it('returns ok when RAID ok and space under 70%', () => {
      component.group.patchValue({ raidStatus: 'ok', totalSpaceGB: 4, totalSpaceUnit: 'TB', usedSpaceGB: 1, usedSpaceUnit: 'TB', disksWithError: [] });
      expect(component.cardHealth).toBe('ok');
    });

    it('returns warn when RAID degraded', () => {
      component.group.patchValue({ raidStatus: 'degraded', disksWithError: [] });
      expect(component.cardHealth).toBe('warn');
    });

    it('returns warn when space ratio exceeds 70%', () => {
      component.group.patchValue({ raidStatus: 'ok', totalSpaceGB: 4, totalSpaceUnit: 'TB', usedSpaceGB: 3, usedSpaceUnit: 'TB', disksWithError: [] });
      expect(component.cardHealth).toBe('warn');
    });

    it('returns crit when RAID failed', () => {
      component.group.patchValue({ raidStatus: 'failed', disksWithError: [] });
      expect(component.cardHealth).toBe('crit');
    });

    it('returns crit when there are disks with error', () => {
      component.group.patchValue({ raidStatus: 'ok', totalSpaceGB: 4, totalSpaceUnit: 'TB', usedSpaceGB: 1, usedSpaceUnit: 'TB', disksWithError: ['Disk 1'] });
      expect(component.cardHealth).toBe('crit');
    });

    it('returns crit when space ratio exceeds 85%', () => {
      component.group.patchValue({ raidStatus: 'ok', totalSpaceGB: 4, totalSpaceUnit: 'TB', usedSpaceGB: 3.8, usedSpaceUnit: 'TB', disksWithError: [] });
      expect(component.cardHealth).toBe('crit');
    });
  });

  describe('diskSlotOptions', () => {
    it('generates disk slot labels from diskCount', () => {
      component.group.patchValue({ diskCount: 3 });
      expect(component.diskSlotOptions).toEqual(['Disk 1', 'Disk 2', 'Disk 3']);
    });

    it('returns empty array when diskCount is 0', () => {
      component.group.patchValue({ diskCount: 0 });
      expect(component.diskSlotOptions).toEqual([]);
    });

    it('returns empty array when diskCount is null', () => {
      component.group.patchValue({ diskCount: null });
      expect(component.diskSlotOptions).toEqual([]);
    });
  });

  describe('firmwareUpdated', () => {
    it('returns false by default', () => {
      expect(component.firmwareUpdated).toBeFalse();
    });

    it('returns true when checkbox is checked', () => {
      component.group.patchValue({ firmwareUpdated: true });
      expect(component.firmwareUpdated).toBeTrue();
    });
  });

  describe('con storage fijo de InfraDoc', () => {
    const fixed = { driveBays: 4, drives: 4, drivesText: '4 x 4 TB', rawTb: 16, usableTb: 10.9, raid: 'RAID 5' };
    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

    beforeEach(() => {
      component.fixedStorage = fixed;
      fixture.detectChanges();
    });

    it('muestra el bloque fijo y oculta cantidad de discos / espacio', () => {
      expect(text()).toContain('Bahías');
      expect(text()).toContain('10.9 TB');
      expect(text()).toContain('RAID 5');
      expect(text()).not.toContain('Cantidad de discos');
      expect(text()).not.toContain('Espacio útil');
    });

    it('muestra los discos como texto de InfraDoc y el bruto', () => {
      expect(text()).toContain('4 x 4 TB');
      expect(text()).toContain('Bruto');
      expect(text()).toContain('16 TB');
    });

    it('sin texto de discos ni bruto (log guardado) muestra la cantidad y no el bruto', () => {
      component.fixedStorage = { ...fixed, drivesText: null, rawTb: null };
      fixture.detectChanges();
      expect(text()).not.toContain('Bruto');
      expect((fixture.nativeElement as HTMLElement).querySelector('.qdc-fixed')?.textContent).toContain('4');
    });

    it('las opciones de discos con error salen de los discos de InfraDoc', () => {
      component.group.patchValue({ diskCount: 2 });
      expect(component.diskSlotOptions).toEqual(['Disk 1', 'Disk 2', 'Disk 3', 'Disk 4']);
    });

    it('% de uso contra la capacidad útil en TB', () => {
      component.group.patchValue({ usedSpaceGB: 8.4, usedSpaceUnit: 'TB' });
      expect(component.spaceRatio).toBeCloseTo(77.06, 1);
    });

    it('% de uso con usado en GB convierte a TB (1 TB = 1024 GB)', () => {
      component.group.patchValue({ usedSpaceGB: 5580.8, usedSpaceUnit: 'GB' });
      expect(component.spaceRatio).toBeCloseTo(50, 1);
    });

    it('badge con tipo de RAID y estado', () => {
      component.group.patchValue({ raidStatus: 'degraded' });
      expect(component.raidBadgeLabel()).toBe('RAID 5: Degradado');
    });
  });

  describe('sin storage de InfraDoc (respaldo manual)', () => {
    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

    it('muestra los campos manuales y el aviso', () => {
      component.fixedStorage = null;
      fixture.detectChanges();
      expect(text()).toContain('Cantidad de discos');
      expect(text()).toContain('Espacio útil');
      expect(text()).toContain('Sin discos ni capacidad en InfraDoc: cargalos a mano este mes y completá la ficha.');
    });

    it('mientras carga la ficha no muestra campos manuales ni aviso', () => {
      component.fixedStorage = null;
      component.storageLoading = true;
      fixture.detectChanges();
      expect(text()).not.toContain('Cantidad de discos');
      expect(text()).not.toContain('Espacio útil');
      expect(text()).not.toContain('Sin discos ni capacidad en InfraDoc');
      expect(text()).toContain('Cargando discos y capacidad de InfraDoc');
    });

    it('en solo lectura no muestra el aviso', () => {
      component.fixedStorage = null;
      component.readOnly = true;
      fixture.detectChanges();
      expect(text()).not.toContain('Sin discos ni capacidad en InfraDoc');
    });

    it('badge sin tipo de RAID', () => {
      component.group.patchValue({ raidStatus: 'degraded' });
      expect(component.raidBadgeLabel()).toBe('RAID: Degradado');
    });
  });
});
