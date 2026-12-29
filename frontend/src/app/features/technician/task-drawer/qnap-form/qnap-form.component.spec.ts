import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, SimpleChange } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { QnapFormComponent } from './qnap-form.component';
import { Task } from '../../../../core/models/task.models';
import { ClientInfrastructure } from '../../../../core/models/infradoc.models';
import { QnapPayload } from '../../../../core/models/maintenance-log.models';
import { NasDoc, NasProbe } from '../../../../core/models/nas-doc.models';
import { InfradocService } from '../../../../core/services/infradoc.service';
import { Observable, of, Subject, throwError } from 'rxjs';

const makeTask = (): Task => ({
  id: '1',
  clientId: '10',
  technicianId: '2',
  type: 'QNAP_MAINTENANCE',
  status: 'PENDING',
  scheduledDate: '2026-06-01T00:00:00.000Z',
  completedDate: null,
  odooTicketId: null,
  expirationType: null,
  createdAt: '2026-05-01T00:00:00.000Z',
});

const makeInfra = (): ClientInfrastructure => ({
  esxiHosts: [],
  windowsVMs: [],
  domainControllers: [],
  linuxVMs: [],
  nas: [
    { assetId: 10, name: 'QNAP-01', ip: '192.168.1.21', bmcIp: null, bmcType: null, os: null, make: 'QNAP', model: 'TS-453D', uri1: null, uri2: null },
    { assetId: 11, name: 'QNAP-02', ip: '192.168.1.22', bmcIp: null, bmcType: null, os: null, make: 'QNAP', model: 'TS-653D', uri1: null, uri2: null },
  ],
  routers: [],
});

const makeSingleNasInfra = (): ClientInfrastructure => ({
  ...makeInfra(),
  nas: [{ assetId: 10, name: 'QNAP-01', ip: '192.168.1.21', bmcIp: null, bmcType: null, os: null, make: 'QNAP', model: 'TS-453D', uri1: null, uri2: null }],
});

const makeNasDoc = (o: Partial<NasDoc> = {}): NasDoc => ({
  assetId: 10, name: 'QNAP-01', make: 'QNAP', model: 'TS-453D', serial: 'Q1', os: 'QTS 5.2',
  purchaseDate: '2022-01-10', driveBays: 4, drives: 4, drivesText: '4 x 4 TB', rawTb: 16, usableTb: 10.9, raid: 'RAID 5', ports: 2,
  ip: '192.168.1.21', mac: 'AA', networkName: 'LAN', url: 'nas.ddns.net:808',
  missing: [], errors: [], warnings: [], infradocUrl: 'https://doc/x',
  ...o,
});

describe('QnapFormComponent', () => {
  let component: QnapFormComponent;
  let fixture: ComponentFixture<QnapFormComponent>;
  let infradoc: { getNasDoc: jasmine.Spy; probeNasAccess: jasmine.Spy };

  function init(infra = makeInfra(), savedPayload: QnapPayload | null = null, readOnly = false): void {
    fixture = TestBed.createComponent(QnapFormComponent);
    component = fixture.componentInstance;
    component.task = makeTask();
    component.infrastructure = infra;
    component.savedPayload = savedPayload;
    component.readOnly = readOnly;
    component.ngOnChanges({
      infrastructure: new SimpleChange(undefined, infra, true),
    });
    fixture.detectChanges();
  }

  beforeEach(async () => {
    infradoc = {
      getNasDoc: jasmine.createSpy('getNasDoc').and.returnValue(of([])),
      probeNasAccess: jasmine.createSpy('probeNasAccess'),
    };
    await TestBed.configureTestingModule({
      declarations: [QnapFormComponent],
      providers: [{ provide: InfradocService, useValue: infradoc }],
      imports: [
        ReactiveFormsModule,
        NoopAnimationsModule,
        MatCheckboxModule,
        MatFormFieldModule,
        MatSelectModule,
        MatInputModule,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  describe('form initialization', () => {
    it('crea un FormGroup por cada NAS en infrastructure', () => {
      init();
      expect(component.qnapDeviceControls.length).toBe(2);
    });

    it('cada FormGroup tiene los controles esperados', () => {
      init();
      const group = component.qnapDeviceControls.at(0);
      expect(group.get('diskCount')).not.toBeNull();
      expect(group.get('totalSpaceGB')).not.toBeNull();
      expect(group.get('totalSpaceUnit')).not.toBeNull();
      expect(group.get('usedSpaceGB')).not.toBeNull();
      expect(group.get('usedSpaceUnit')).not.toBeNull();
      expect(group.get('disksWithError')).not.toBeNull();
      expect(group.get('raidStatus')).not.toBeNull();
      expect(group.get('firmwareVersion')).not.toBeNull();
      expect(group.get('firmwareUpdated')).not.toBeNull();
      expect(group.get('firmwareNewVersion')).not.toBeNull();
    });

    it('totalSpaceUnit y usedSpaceUnit default a "GB"', () => {
      init();
      expect(component.qnapDeviceControls.at(0).get('totalSpaceUnit')?.value).toBe('GB');
      expect(component.qnapDeviceControls.at(0).get('usedSpaceUnit')?.value).toBe('GB');
    });

    it('raidStatus default a "ok"', () => {
      init();
      expect(component.qnapDeviceControls.at(0).get('raidStatus')?.value).toBe('ok');
    });
  });

  describe('buildPayload', () => {
    it('retorna QnapPayload con type QNAP_MAINTENANCE', () => {
      init(makeSingleNasInfra());
      expect(component.buildPayload().type).toBe('QNAP_MAINTENANCE');
    });

    it('mapea deviceId y deviceName desde infrastructure.nas', () => {
      init(makeSingleNasInfra());
      const payload = component.buildPayload();
      expect(payload.qnap[0].deviceId).toBe(10);
      expect(payload.qnap[0].deviceName).toBe('QNAP-01');
    });

    it('incluye firmwareNewVersion cuando firmwareUpdated es true', () => {
      init(makeSingleNasInfra());
      component.qnapDeviceControls.at(0).patchValue({ firmwareUpdated: true, firmwareNewVersion: '5.2.0.2800' });
      const payload = component.buildPayload();
      expect(payload.qnap[0].firmwareUpdated).toBe(true);
      expect(payload.qnap[0].firmwareNewVersion).toBe('5.2.0.2800');
    });

    it('NO incluye firmwareNewVersion cuando firmwareUpdated es false', () => {
      init(makeSingleNasInfra());
      component.qnapDeviceControls.at(0).patchValue({ firmwareUpdated: false, firmwareNewVersion: '5.2.0.2800' });
      expect(component.buildPayload().qnap[0].firmwareNewVersion).toBeUndefined();
    });

    it('incluye notes cuando está presente', () => {
      init(makeSingleNasInfra());
      component.form.patchValue({ notes: 'revisado' });
      expect(component.buildPayload().notes).toBe('revisado');
    });

    it('omite notes cuando está vacío', () => {
      init(makeSingleNasInfra());
      component.form.patchValue({ notes: '' });
      expect(component.buildPayload().notes).toBeUndefined();
    });

    it('incluye todos los dispositivos NAS', () => {
      init();
      expect(component.buildPayload().qnap.length).toBe(2);
    });

    it('preserva totalSpaceUnit y usedSpaceUnit en el payload', () => {
      init(makeSingleNasInfra());
      component.qnapDeviceControls.at(0).patchValue({ totalSpaceUnit: 'TB', usedSpaceUnit: 'TB' });
      const payload = component.buildPayload();
      expect(payload.qnap[0].totalSpaceUnit).toBe('TB');
      expect(payload.qnap[0].usedSpaceUnit).toBe('TB');
    });
  });

  describe('patchFormFromPayload via savedPayload en ngOnChanges', () => {
    it('parchea diskCount, raidStatus, disksWithError desde savedPayload', () => {
      const saved: QnapPayload = {
        type: 'QNAP_MAINTENANCE',
        qnap: [{
          deviceId: 10, deviceName: 'QNAP-01',
          diskCount: 4, totalSpaceGB: 16000, usedSpaceGB: 11200,
          totalSpaceUnit: 'GB', usedSpaceUnit: 'GB',
          disksWithError: ['Disk 2'], raidStatus: 'degraded',
          firmwareVersion: '5.1.0.2566', firmwareUpdated: false,
        }],
      };
      init(makeSingleNasInfra(), saved);

      expect(component.qnapDeviceControls.at(0).get('diskCount')?.value).toBe(4);
      expect(component.qnapDeviceControls.at(0).get('raidStatus')?.value).toBe('degraded');
      expect(component.qnapDeviceControls.at(0).get('disksWithError')?.value).toEqual(['Disk 2']);
    });

    it('parchea firmwareNewVersion cuando está en el payload', () => {
      const saved: QnapPayload = {
        type: 'QNAP_MAINTENANCE',
        qnap: [{
          deviceId: 10, deviceName: 'QNAP-01',
          diskCount: 4, totalSpaceGB: 8, totalSpaceUnit: 'TB',
          usedSpaceGB: 5, usedSpaceUnit: 'TB',
          disksWithError: [], raidStatus: 'ok',
          firmwareVersion: '5.1.0.2400',
          firmwareUpdated: true, firmwareNewVersion: '5.2.0.2800',
        }],
      };
      init(makeSingleNasInfra(), saved);

      expect(component.qnapDeviceControls.at(0).get('firmwareUpdated')?.value).toBe(true);
      expect(component.qnapDeviceControls.at(0).get('firmwareNewVersion')?.value).toBe('5.2.0.2800');
    });

    it('parchea totalSpaceUnit y usedSpaceUnit', () => {
      const saved: QnapPayload = {
        type: 'QNAP_MAINTENANCE',
        qnap: [{
          deviceId: 10, deviceName: 'QNAP-01',
          diskCount: 4, totalSpaceGB: 8, totalSpaceUnit: 'TB',
          usedSpaceGB: 5, usedSpaceUnit: 'TB',
          disksWithError: [], raidStatus: 'ok',
          firmwareVersion: '5.1.0', firmwareUpdated: false,
        }],
      };
      init(makeSingleNasInfra(), saved);

      expect(component.qnapDeviceControls.at(0).get('totalSpaceUnit')?.value).toBe('TB');
      expect(component.qnapDeviceControls.at(0).get('usedSpaceUnit')?.value).toBe('TB');
    });

    it('defaultea totalSpaceUnit a GB cuando el payload no tiene units (logs viejos)', () => {
      const saved: QnapPayload = {
        type: 'QNAP_MAINTENANCE',
        qnap: [{
          deviceId: 10, deviceName: 'QNAP-01',
          diskCount: 4, totalSpaceGB: 16000, usedSpaceGB: 11200,
          disksWithError: [], raidStatus: 'ok',
          firmwareVersion: '5.1.0', firmwareUpdated: false,
        }],
      };
      init(makeSingleNasInfra(), saved);

      expect(component.qnapDeviceControls.at(0).get('totalSpaceUnit')?.value).toBe('GB');
    });

    it('matchea por deviceId, ignora entries que no están en infrastructure', () => {
      const saved: QnapPayload = {
        type: 'QNAP_MAINTENANCE',
        qnap: [
          { deviceId: 99, deviceName: 'OTRO', diskCount: 2, totalSpaceGB: 100, usedSpaceGB: 50, disksWithError: [], raidStatus: 'ok', firmwareVersion: '1.0', firmwareUpdated: false },
          { deviceId: 10, deviceName: 'QNAP-01', diskCount: 4, totalSpaceGB: 16000, usedSpaceGB: 11200, disksWithError: [], raidStatus: 'ok', firmwareVersion: '5.1.0', firmwareUpdated: false },
        ],
      };
      init(makeSingleNasInfra(), saved);

      expect(component.qnapDeviceControls.at(0).get('diskCount')?.value).toBe(4);
    });
  });

  describe('readOnly', () => {
    it('deshabilita el formulario cuando readOnly es true', () => {
      fixture = TestBed.createComponent(QnapFormComponent);
      component = fixture.componentInstance;
      component.task = makeTask();
      component.infrastructure = makeSingleNasInfra();
      component.readOnly = true;
      component.ngOnChanges({ infrastructure: new SimpleChange(undefined, makeSingleNasInfra(), true) });
      fixture.detectChanges();

      expect(component.form.disabled).toBe(true);
    });
  });

  describe('submit', () => {
    it('emite requestComplete con el payload del formulario', () => {
      init(makeSingleNasInfra());
      const emitted: QnapPayload[] = [];
      component.requestComplete.subscribe((p: QnapPayload) => emitted.push(p));

      component.submit();

      expect(emitted.length).toBe(1);
      expect(emitted[0].type).toBe('QNAP_MAINTENANCE');
    });
  });

  describe('submitNotDone', () => {
    it('emite requestNotDone', () => {
      init(makeSingleNasInfra());
      let emitted = false;
      component.requestNotDone.subscribe(() => { emitted = true; });

      component.submitNotDone();

      expect(emitted).toBe(true);
    });
  });

  describe('ficha InfraDoc', () => {
    const fixedFrom = (doc: NasDoc) => ({
      driveBays: doc.driveBays, drives: doc.drives!, drivesText: doc.drivesText, rawTb: doc.rawTb, usableTb: doc.usableTb!, raid: doc.raid,
    });

    it('pide la ficha del cliente una vez por tarea', () => {
      init(makeSingleNasInfra());
      expect(infradoc.getNasDoc).toHaveBeenCalledOnceWith('10');
      component.ngOnChanges({ readOnly: new SimpleChange(false, false, false) });
      expect(infradoc.getNasDoc).toHaveBeenCalledTimes(1);
    });

    it('en solo lectura no pide la ficha', () => {
      init(makeSingleNasInfra(), null, true);
      expect(infradoc.getNasDoc).not.toHaveBeenCalled();
    });

    it('fixedStorageFor: con discos y capacidad de InfraDoc', () => {
      const doc = makeNasDoc();
      infradoc.getNasDoc.and.returnValue(of([doc]));
      init(makeSingleNasInfra());
      expect(component.fixedStorageFor(0)).toEqual(fixedFrom(doc));
    });

    it('fixedStorageFor: sin capacidad útil → null (respaldo)', () => {
      infradoc.getNasDoc.and.returnValue(of([makeNasDoc({ usableTb: null, missing: ['usableTb'] })]));
      init(makeSingleNasInfra());
      expect(component.fixedStorageFor(0)).toBeNull();
    });

    it('precarga la versión de firmware con el SO de InfraDoc', () => {
      infradoc.getNasDoc.and.returnValue(of([makeNasDoc({ os: 'QTS 5.2.0.2802' })]));
      init(makeSingleNasInfra());
      expect(component.getQnapGroup(0).value.firmwareVersion).toBe('QTS 5.2.0.2802');
    });

    it('no pisa una versión de firmware ya cargada en el borrador', () => {
      infradoc.getNasDoc.and.returnValue(of([makeNasDoc({ os: 'QTS 5.2.0.2802' })]));
      const saved: QnapPayload = {
        type: 'QNAP_MAINTENANCE',
        qnap: [{
          deviceId: 10, deviceName: 'QNAP-01', diskCount: 4, totalSpaceGB: 10.9, totalSpaceUnit: 'TB',
          usedSpaceGB: 5, usedSpaceUnit: 'TB', disksWithError: [], raidStatus: 'ok', firmwareVersion: '5.1.0',
          firmwareUpdated: false, storageSource: 'infradoc',
        }],
      };
      init(makeSingleNasInfra(), saved);
      expect(component.getQnapGroup(0).value.firmwareVersion).toBe('5.1.0');
    });

    it('sin SO en InfraDoc la versión queda vacía para cargar a mano', () => {
      infradoc.getNasDoc.and.returnValue(of([makeNasDoc({ os: null, missing: ['os'] })]));
      init(makeSingleNasInfra());
      expect(component.getQnapGroup(0).value.firmwareVersion).toBe('');
    });

    it('fixedStorageFor en solo lectura: lo guardado si vino de InfraDoc', () => {
      const saved: QnapPayload = {
        type: 'QNAP_MAINTENANCE',
        qnap: [{
          deviceId: 10, deviceName: 'QNAP-01', diskCount: 4, totalSpaceGB: 10.9, totalSpaceUnit: 'TB',
          usedSpaceGB: 5, usedSpaceUnit: 'TB', disksWithError: [], raidStatus: 'ok', firmwareVersion: '',
          firmwareUpdated: false, storageSource: 'infradoc',
        }],
      };
      init(makeSingleNasInfra(), saved, true);
      expect(component.fixedStorageFor(0)).toEqual({ driveBays: null, drives: 4, drivesText: null, rawTb: null, usableTb: 10.9, raid: null });
    });

    it('fixedStorageFor en solo lectura: log viejo sin storageSource → null', () => {
      const saved: QnapPayload = {
        type: 'QNAP_MAINTENANCE',
        qnap: [{
          deviceId: 10, deviceName: 'QNAP-01', diskCount: 4, totalSpaceGB: 4, totalSpaceUnit: 'TB',
          usedSpaceGB: 1, usedSpaceUnit: 'TB', disksWithError: [], raidStatus: 'ok', firmwareVersion: '',
          firmwareUpdated: false,
        }],
      };
      init(makeSingleNasInfra(), saved, true);
      expect(component.fixedStorageFor(0)).toBeNull();
    });

    it('no completa mientras la ficha está cargando', () => {
      infradoc.getNasDoc.and.returnValue(new Subject<NasDoc[]>() as Observable<NasDoc[]>);
      init(makeSingleNasInfra());
      const emitted: QnapPayload[] = [];
      component.requestComplete.subscribe((p: QnapPayload) => emitted.push(p));
      component.submit();
      expect(emitted.length).toBe(0);
    });

    it('Completar mientras carga la ficha avisa que hay que esperar', () => {
      infradoc.getNasDoc.and.returnValue(new Subject<NasDoc[]>() as Observable<NasDoc[]>);
      init(makeSingleNasInfra());
      component.submit();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent)
        .toContain('Esperá a que cargue la ficha de InfraDoc para completar.');
    });

    it('payload con ficha: storage de InfraDoc y docCheck', () => {
      infradoc.getNasDoc.and.returnValue(of([makeNasDoc({ missing: ['mac'], mac: null })]));
      init(makeSingleNasInfra());
      const p = component.buildPayload();
      expect(p.qnap[0]).toEqual(jasmine.objectContaining({
        diskCount: 4, totalSpaceGB: 10.9, totalSpaceUnit: 'TB', storageSource: 'infradoc',
      }));
      expect(p.docCheck!.length).toBe(1);
      expect(p.docCheck![0]).toEqual(jasmine.objectContaining({ assetId: 10, hostName: 'QNAP-01', missing: ['mac'] }));
    });

    it('borrador manual + ficha con datos → manda InfraDoc', () => {
      infradoc.getNasDoc.and.returnValue(of([makeNasDoc()]));
      const draft: QnapPayload = {
        type: 'QNAP_MAINTENANCE',
        qnap: [{
          deviceId: 10, deviceName: 'QNAP-01', diskCount: 2, totalSpaceGB: 3, totalSpaceUnit: 'TB',
          usedSpaceGB: 1, usedSpaceUnit: 'TB', disksWithError: [], raidStatus: 'ok', firmwareVersion: '',
          firmwareUpdated: false, storageSource: 'manual',
        }],
      };
      init(makeSingleNasInfra(), draft);
      const q = component.buildPayload().qnap[0];
      expect(q.storageSource).toBe('infradoc');
      expect(q.diskCount).toBe(4);
      expect(q.totalSpaceGB).toBe(10.9);
    });

    it('InfraDoc caído: completa en modo manual y sin docCheck', () => {
      infradoc.getNasDoc.and.returnValue(throwError(() => new Error('boom')));
      init(makeSingleNasInfra());
      component.getQnapGroup(0).patchValue({ diskCount: 2, totalSpaceGB: 3, totalSpaceUnit: 'TB' });
      const emitted: QnapPayload[] = [];
      component.requestComplete.subscribe((p: QnapPayload) => emitted.push(p));
      component.submit();
      expect(emitted.length).toBe(1);
      expect(emitted[0].docCheck).toBeUndefined();
      expect(emitted[0].qnap[0]).toEqual(jasmine.objectContaining({ diskCount: 2, totalSpaceGB: 3, storageSource: 'manual' }));
    });

    it('onProbe guarda el resultado y lo incluye en el docCheck', () => {
      infradoc.getNasDoc.and.returnValue(of([makeNasDoc()]));
      const probe: NasProbe = { assetId: 10, port: 808, reachable: true, ms: 120 };
      infradoc.probeNasAccess.and.returnValue(of(probe));
      init(makeSingleNasInfra());
      component.onProbe(10);
      expect(infradoc.getNasDoc).toHaveBeenCalledTimes(1);
      expect(component.probes.get(10)).toEqual(probe);
      expect(component.buildPayload().docCheck![0].probe).toEqual({ port: 808, reachable: true });
    });
  });

  describe('avisar y releer la ficha', () => {
    it('avisa lo que faltaba al cargar; en solo lectura o con error, no', () => {
      const load = (docs$: Observable<NasDoc[]>, readOnly = false): any[] => {
        const seen: any[] = [];
        infradoc.getNasDoc.and.returnValue(docs$);
        component = TestBed.createComponent(QnapFormComponent).componentInstance;
        component.docLoaded.subscribe(d => seen.push(d));
        component.task = makeTask();
        component.infrastructure = makeSingleNasInfra();
        component.readOnly = readOnly;
        component.ngOnChanges({ infrastructure: new SimpleChange(undefined, component.infrastructure, true) });
        component.ngOnChanges({ readOnly: new SimpleChange(readOnly, readOnly, false) });
        return seen;
      };
      const seen = load(of([makeNasDoc({ missing: ['raid'] })]));
      expect(seen.length).toBe(1);
      expect(seen[0][0].missing).toEqual(['raid']);
      expect(load(of([makeNasDoc()]), true)).toEqual([]);
      expect(load(of([]))).toEqual([]);
      expect(load(throwError(() => new Error('boom')))).toEqual([]);
    });

    it('al releer trae lo nuevo sin tocar lo cargado', () => {
      infradoc.getNasDoc.and.returnValue(of([makeNasDoc({ missing: ['raid'], os: 'QTS 5.2' })]));
      init(makeSingleNasInfra());
      component.getQnapGroup(0).patchValue({ usedSpaceGB: 7, firmwareVersion: 'QTS 5.1' });
      const before = component.form.getRawValue();

      infradoc.getNasDoc.and.returnValue(of([makeNasDoc({ missing: [], os: 'QTS 9' })]));
      let result: any;
      component.refreshDocCheck().subscribe(r => { result = r; });
      expect(result[0].missing).toEqual([]);
      expect(component.form.getRawValue()).toEqual(before);
    });

    it('si no se puede releer devuelve null y conserva la primera lectura', () => {
      infradoc.getNasDoc.and.returnValue(of([makeNasDoc({ missing: ['raid'] })]));
      init(makeSingleNasInfra());
      infradoc.getNasDoc.and.returnValue(throwError(() => new Error('boom')));
      let result: unknown = 'sin emitir';
      component.refreshDocCheck().subscribe(r => { result = r; });
      expect(result).toBeNull();
      expect(component.docLoadError).toBe(false);
      expect(component.buildPayload().docCheck?.[0].missing).toEqual(['raid']);
    });
  });
});
