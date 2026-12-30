import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { NEVER, of, throwError, Observable } from 'rxjs';
import { RouterFormComponent } from './router-form.component';
import { RouterDeviceCardComponent } from './router-device-card/router-device-card.component';
import { CardShellComponent } from '../../../../shared/components/card-shell/card-shell.component';
import { ClientInfrastructure, InfraAsset } from '../../../../core/models/infradoc.models';
import { RouterMaintenancePayload } from '../../../../core/models/maintenance-log.models';
import { HaPairDoc, RouterDoc, RouterDocEntry, RouterProbe } from '../../../../core/models/router-doc.models';
import { Task } from '../../../../core/models/task.models';
import { InfradocService } from '../../../../core/services/infradoc.service';

const makeTask = (): Task => ({
  id: '1', clientId: '10', technicianId: '2',
  type: 'ROUTER_MAINTENANCE', status: 'PENDING',
  scheduledDate: '2026-06-27T00:00:00.000Z',
  completedDate: null, odooTicketId: null, expirationType: null,
  createdAt: '2026-06-01T00:00:00.000Z',
});

const makeRouter = (o: Partial<InfraAsset> = {}): InfraAsset => ({
  assetId: 1, name: 'router-mikrotik', ip: '192.168.0.1',
  os: null, make: 'MikroTik', model: 'RB4011', bmcIp: null, bmcType: null,
  uri1: null, uri2: null, ...o,
});

const makeInfra = (routers: InfraAsset[] = [makeRouter()]): ClientInfrastructure => ({
  esxiHosts: [], windowsVMs: [], domainControllers: [], linuxVMs: [], nas: [], routers,
});

const docEntry = (o: Partial<RouterDocEntry> = {}): RouterDocEntry => ({
  assetId: 1, name: 'router-mikrotik', kind: 'mikrotik', make: 'Mikrotik', model: 'RB4011', firmware: '7.16',
  purchaseDate: '2024-01-01', ip: '192.168.0.1', url: null, locationId: 3, missing: [], warnings: [],
  infradocUrl: 'https://doc/x', ...o,
});

const haPair = (o: Partial<HaPairDoc> = {}): HaPairDoc => ({
  locationId: 3, locationName: 'Central',
  master: docEntry({ assetId: 15, name: 'RT-M', haRole: 'master', url: 'm.ddns.net' }),
  backup: docEntry({ assetId: 16, name: 'RT-B', haRole: 'backup', url: 'b.ddns.net' }),
  ...o,
});

const makeDoc = (o: Partial<RouterDoc> = {}): RouterDoc => ({
  routers: [docEntry()], haPairs: [], networks: [], networkMissing: [], networkErrors: [], networkWarnings: [],
  networkLoadError: false, ...o,
});

const MIKROTIK_OK = {
  firmware: 'up_to_date', backup: 'yes', vpnDisabledUsers: 'none', natOpenNoAddressList: 'none', dualIsp: 'single',
};

describe('RouterFormComponent', () => {
  let component: RouterFormComponent;
  let infradoc: { getRouterDoc: jasmine.Spy; probeRouterAccess: jasmine.Spy };

  const init = (
    infra: ClientInfrastructure = makeInfra(),
    doc: Observable<RouterDoc> = of(makeDoc()),
    opts: { readOnly?: boolean; saved?: RouterMaintenancePayload } = {},
  ) => {
    infradoc.getRouterDoc.and.returnValue(doc);
    component.infrastructure = infra;
    component.readOnly = opts.readOnly ?? false;
    component.savedPayload = opts.saved ?? null;
    component.ngOnChanges({ infrastructure: {} as never, task: {} as never });
  };

  beforeEach(() => {
    infradoc = {
      getRouterDoc: jasmine.createSpy('getRouterDoc').and.returnValue(of(makeDoc())),
      probeRouterAccess: jasmine.createSpy('probeRouterAccess'),
    };
    component = new RouterFormComponent(new FormBuilder(), infradoc as unknown as InfradocService);
    component.task = makeTask();
  });

  describe('form', () => {
    it('un grupo por router con los controles del checklist', () => {
      init(makeInfra([makeRouter(), makeRouter({ assetId: 2, name: 'fw-02' })]));
      expect(component.routerControls.length).toBe(2);
      expect(Object.keys(component.getRouterGroup(0).controls)).toEqual(
        ['firmware', 'firmwareVersion', 'backup', 'vpnDisabledUsers', 'natOpenNoAddressList', 'dualIsp'],
      );
    });

    it('carga la ficha del cliente en vivo', () => {
      init();
      expect(infradoc.getRouterDoc).toHaveBeenCalledWith('10');
      expect(component.routerDoc).not.toBeNull();
    });

    it('MikroTik completo es válido; vacío no', () => {
      init();
      expect(component.form.invalid).toBe(true);
      component.getRouterGroup(0).patchValue(MIKROTIK_OK);
      expect(component.form.valid).toBe(true);
    });

    it('"Actualizado" exige versión instalada', () => {
      init();
      component.getRouterGroup(0).patchValue({ ...MIKROTIK_OK, firmware: 'updated' });
      expect(component.form.invalid).toBe(true);
      component.getRouterGroup(0).patchValue({ firmwareVersion: '7.16.2' });
      expect(component.form.valid).toBe(true);
    });

    it('UniFi es válido sin VPN ni NAT', () => {
      init(makeInfra([makeRouter({ make: 'Ubiquiti' })]), of(makeDoc({ routers: [docEntry({ kind: 'unifi' })] })));
      component.getRouterGroup(0).patchValue({ firmware: 'up_to_date', backup: 'yes', dualIsp: 'yes' });
      expect(component.form.valid).toBe(true);
    });

    it('par HA incompleto → sin controles de par (Review Focus 4)', () => {
      init(makeInfra(), of(makeDoc({ haPairs: [haPair({ backup: null })] })));
      expect(component.haPairControls.length).toBe(0);
    });

    it('par HA completo → un grupo con los 4 controles requeridos', () => {
      init(makeInfra(), of(makeDoc({ haPairs: [haPair()] })));
      expect(component.haPairControls.length).toBe(1);
      component.getRouterGroup(0).patchValue(MIKROTIK_OK);
      expect(component.form.invalid).toBe(true);
      component.getHaPairGroup(0).patchValue({ vrrpRoles: 'ok', priority: 'ok', sameVersion: 'ok', syncScript: 'none' });
      expect(component.form.valid).toBe(true);
    });
  });

  describe('buildPayload()', () => {
    it('checks completos, sin firmwareUpdated/backupDone', () => {
      init();
      component.getRouterGroup(0).patchValue({ ...MIKROTIK_OK, firmware: 'updated', firmwareVersion: '7.16.2' });

      const r = component.buildPayload().router[0];

      expect(r).toEqual({
        routerId: 1, routerName: 'router-mikrotik', kind: 'mikrotik', firmwareVersion: '7.16.2',
        checks: { firmware: 'updated', backup: 'yes', vpnDisabledUsers: 'none', natOpenNoAddressList: 'none', dualIsp: 'single' },
      });
      expect('firmwareUpdated' in r).toBe(false);
    });

    it('UniFi → checks sin VPN ni NAT', () => {
      init(makeInfra([makeRouter({ make: 'Ubiquiti' })]), of(makeDoc({ routers: [docEntry({ kind: 'unifi' })] })));
      component.getRouterGroup(0).patchValue({ firmware: 'up_to_date', backup: 'yes', dualIsp: 'yes' });

      expect(component.buildPayload().router[0].checks).toEqual({ firmware: 'up_to_date', backup: 'yes', dualIsp: 'yes' });
    });

    it('incluye docCheck cuando la ficha cargó', () => {
      init(makeInfra(), of(makeDoc({ networkMissing: [{ key: 'wan', label: 'WAN / Modem-ONT' }] })));
      expect(component.buildPayload().docCheck?.missing).toEqual(['wan']);
    });

    it('par completo + probes con misma IP → HA_SAME_IP y probes con sameIp', () => {
      init(makeInfra(), of(makeDoc({ haPairs: [haPair()] })));
      const probe = (assetId: number): RouterProbe => ({ assetId, reachable: true, ms: 10, resolvedIp: '181.1.1.10' });
      infradoc.probeRouterAccess.and.callFake((id: number) => of(probe(id)));
      component.getHaPairGroup(0).patchValue({ vrrpRoles: 'ok', priority: 'ok', sameVersion: 'problem', syncScript: 'ok' });

      component.probeHa([15, 16]);
      const payload = component.buildPayload();

      expect(payload.docCheck!.errors).toContain('HA_SAME_IP:15-16');
      expect(payload.haPairs).toEqual([{
        masterId: 15, backupId: 16,
        checks: { vrrpRoles: 'ok', priority: 'ok', sameVersion: 'problem', syncScript: 'ok' },
        probes: [{ assetId: 15, reachable: true, sameIp: true }, { assetId: 16, reachable: true, sameIp: true }],
      }]);
      expect(JSON.stringify(payload)).not.toContain('181.1.1.10');
    });

    it('haRole del router en el payload', () => {
      init(makeInfra([makeRouter({ assetId: 15, name: 'RT-M' })]), of(makeDoc({ routers: [], haPairs: [haPair()] })));
      expect(component.buildPayload().router[0].haRole).toBe('master');
    });

    it('notas: incluidas si hay, omitidas si vacías', () => {
      init();
      component.form.patchValue({ notes: 'revisar config' });
      expect(component.buildPayload().notes).toBe('revisar config');
      component.form.patchValue({ notes: '' });
      expect(component.buildPayload().notes).toBeUndefined();
    });
  });

  describe('getRouterDoc con error (Review Focus 2)', () => {
    beforeEach(() => init(makeInfra(), throwError(() => new Error('boom'))));

    it('marca el error y el payload no lleva docCheck', () => {
      expect(component.docLoadError).toBe(true);
      expect(component.buildPayload().docCheck).toBeUndefined();
    });

    it('submit emite si el checklist está completo', () => {
      let emitted: RouterMaintenancePayload | undefined;
      component.requestComplete.subscribe(p => (emitted = p));
      component.getRouterGroup(0).patchValue(MIKROTIK_OK);

      component.submit();

      expect(emitted?.type).toBe('ROUTER_MAINTENANCE');
    });
  });

  describe('ficha todavía cargando', () => {
    beforeEach(() => init(makeInfra(), NEVER));

    it('submit() no emite hasta que llega la ficha (si no, se cerraría sin docCheck)', () => {
      let emitted = false;
      component.requestComplete.subscribe(() => (emitted = true));
      component.getRouterGroup(0).patchValue(MIKROTIK_OK);

      component.submit();

      expect(emitted).toBe(false);
      expect(component.submitAttempted).toBe(true);
    });
  });

  describe('outputs', () => {
    beforeEach(() => init());

    it('submit() con un toggle vacío no emite y marca el intento', () => {
      let emitted = false;
      component.requestComplete.subscribe(() => (emitted = true));
      component.getRouterGroup(0).patchValue({ ...MIKROTIK_OK, dualIsp: null });

      component.submit();

      expect(emitted).toBe(false);
      expect(component.submitAttempted).toBe(true);
    });

    it('save() emite aunque falten controles', () => {
      let emitted: RouterMaintenancePayload | undefined;
      component.requestSave.subscribe(p => (emitted = p));
      component.save();
      expect(emitted?.type).toBe('ROUTER_MAINTENANCE');
    });

    it('submitNotDone() emite requestNotDone', () => {
      let emitted = false;
      component.requestNotDone.subscribe(() => (emitted = true));
      component.submitNotDone();
      expect(emitted).toBe(true);
    });
  });

  describe('patchFormFromPayload()', () => {
    it('restaura checks guardados', () => {
      init(makeInfra(), of(makeDoc()), {
        saved: { type: 'ROUTER_MAINTENANCE', router: [{ routerId: 1, routerName: 'r', checks: { ...MIKROTIK_OK } as never }] },
      });
      expect(component.getRouterGroup(0).getRawValue()).toEqual({ ...MIKROTIK_OK, firmwareVersion: '' });
    });

    it('legado: firmwareUpdated true → updated + versión; backupDone false → vacío', () => {
      init(makeInfra(), of(makeDoc()), {
        saved: {
          type: 'ROUTER_MAINTENANCE',
          router: [{ routerId: 1, routerName: 'r', firmwareUpdated: true, firmwareVersion: '7.14', backupDone: false }],
        },
      });
      const g = component.getRouterGroup(0);
      expect(g.get('firmware')!.value).toBe('updated');
      expect(g.get('firmwareVersion')!.value).toBe('7.14');
      expect(g.get('backup')!.value).toBeNull();
    });

    it('legado: backupDone true → yes', () => {
      init(makeInfra(), of(makeDoc()), {
        saved: { type: 'ROUTER_MAINTENANCE', router: [{ routerId: 1, routerName: 'r', firmwareUpdated: false, backupDone: true }] },
      });
      expect(component.getRouterGroup(0).get('backup')!.value).toBe('yes');
      expect(component.getRouterGroup(0).get('firmware')!.value).toBeNull();
    });

    it('restaura controles del par cuando llega la ficha', () => {
      init(makeInfra(), of(makeDoc({ haPairs: [haPair()] })), {
        saved: {
          type: 'ROUTER_MAINTENANCE', router: [],
          haPairs: [{ masterId: 15, backupId: 16, checks: { vrrpRoles: 'ok', priority: 'problem', sameVersion: 'ok', syncScript: 'none' } }],
        },
      });
      expect(component.getHaPairGroup(0).get('priority')!.value).toBe('problem');
    });

    it('ignora payload de otro tipo', () => {
      init(makeInfra(), of(makeDoc()), { saved: { type: 'QNAP_MAINTENANCE', qnap: [] } as never });
      expect(component.getRouterGroup(0).get('firmware')!.value).toBeNull();
    });
  });

  describe('solo lectura (Review Focus 5)', () => {
    it('payload legado sin docCheck: no llama getRouterDoc, form deshabilitado, sin fichas guardadas', () => {
      init(makeInfra(), of(makeDoc()), {
        readOnly: true,
        saved: { type: 'ROUTER_MAINTENANCE', router: [{ routerId: 1, routerName: 'r', firmwareUpdated: true, backupDone: true }] },
      });
      expect(infradoc.getRouterDoc).not.toHaveBeenCalled();
      expect(component.form.disabled).toBe(true);
      expect(component.savedDocCheck).toBeNull();
      expect(component.savedDocCards).toEqual([]);
    });

    it('con docCheck: arma las cards guardadas por par y por router', () => {
      init(makeInfra([makeRouter({ assetId: 15, name: 'RT-M' }), makeRouter({ assetId: 16, name: 'RT-B' }), makeRouter({ assetId: 20, name: 'RT-X' })]),
        of(makeDoc()), {
          readOnly: true,
          saved: {
            type: 'ROUTER_MAINTENANCE',
            router: [
              { routerId: 15, routerName: 'RT-M', haRole: 'master' },
              { routerId: 16, routerName: 'RT-B', haRole: 'backup' },
              { routerId: 20, routerName: 'RT-X' },
            ],
            haPairs: [{ masterId: 15, backupId: 16, checks: { vrrpRoles: 'ok', priority: 'ok', sameVersion: 'ok', syncScript: 'ok' } }],
            docCheck: {
              missing: ['r:16:firmware', 'r:20:ip', 'wan'], errors: ['HA_SAME_IP:15-16'], warnings: [],
              labels: { 'r:16:firmware': 'RT-B · Firmware', 'r:20:ip': 'RT-X · IP', wan: 'WAN', 'HA_SAME_IP:15-16': 'Par HA · misma IP' },
              checkedAt: '2026-12-06T12:00:00Z',
            },
          },
        });

      expect(component.savedDocCards).toEqual([
        { name: 'Par HA · RT-M / RT-B', labels: ['RT-B · Firmware', 'Par HA · misma IP'] },
        { name: 'RT-X', labels: ['RT-X · IP'] },
      ]);
      expect(component.haPairControls.length).toBe(1);
    });
  });

  describe('render', () => {
    it('router de infraestructura ausente de la ficha → su checklist se muestra igual (Review Focus 3)', async () => {
      await TestBed.configureTestingModule({
        declarations: [RouterFormComponent, RouterDeviceCardComponent, CardShellComponent],
        imports: [NoopAnimationsModule, ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatButtonToggleModule],
        providers: [{ provide: InfradocService, useValue: infradoc }],
        schemas: [NO_ERRORS_SCHEMA],
      }).compileComponents();
      infradoc.getRouterDoc.and.returnValue(of(makeDoc({ routers: [] })));
      const fixture = TestBed.createComponent(RouterFormComponent);
      fixture.componentInstance.task = makeTask();
      fixture.componentInstance.infrastructure = makeInfra([makeRouter({ assetId: 99, name: 'RT-FANTASMA' })]);
      fixture.componentInstance.ngOnChanges({ infrastructure: {} as never, task: {} as never });
      fixture.detectChanges();

      const cards = (fixture.nativeElement as HTMLElement).querySelectorAll('app-router-device-card');
      expect(cards.length).toBe(1);
      expect(cards[0].textContent).toContain('RT-FANTASMA');
    });
  });

  describe('avisar y releer la ficha', () => {
    const withPair = (o: Partial<RouterDoc> = {}) => makeDoc({ routers: [], haPairs: [haPair()], networkMissing: [{ key: 'wan', label: 'WAN / Modem-ONT' }] as never, ...o });
    const infra = () => makeInfra([makeRouter({ assetId: 15, name: 'RT-M' }), makeRouter({ assetId: 16, name: 'RT-B' })]);
    const refresh = (doc: Observable<RouterDoc>): any => {
      infradoc.getRouterDoc.and.returnValue(doc);
      let result: unknown = 'sin emitir';
      component.refreshDocCheck().subscribe(r => { result = r; });
      return result;
    };

    it('avisa una vez lo que faltaba al cargar', () => {
      const spy = jasmine.createSpy('docLoaded');
      component.docLoaded.subscribe(spy);
      init(infra(), of(withPair()));
      component.ngOnChanges({ readOnly: {} as never });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.calls.mostRecent().args[0].missing).toEqual(['wan']);
    });

    it('avisa de nuevo si al probar accesos el par HA comparte IP', () => {
      const spy = jasmine.createSpy('docLoaded');
      component.docLoaded.subscribe(spy);
      init(infra(), of(withPair()));
      const probeWith = (ip: (id: number) => string) => infradoc.probeRouterAccess.and.callFake(
        (id: number) => of({ assetId: id, reachable: true, resolvedIp: ip(id) }));

      probeWith(id => `181.1.1.${id}`);
      component.probeHa([15, 16]);
      expect(spy).toHaveBeenCalledTimes(1);

      probeWith(() => '181.1.1.10');
      component.probeHa([15, 16]);
      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy.calls.mostRecent().args[0].errors).toEqual(['HA_SAME_IP:15-16']);
    });

    it('no avisa en solo lectura, con error ni si no se leyeron las redes', () => {
      const spy = jasmine.createSpy('docLoaded');
      component.docLoaded.subscribe(spy);
      init(infra(), of(withPair({ networkLoadError: true })));
      component.task = { ...makeTask(), id: 'otra' };
      init(infra(), throwError(() => new Error('boom')));
      component.task = { ...makeTask(), id: 'tercera' };
      init(infra(), of(withPair()), { readOnly: true });
      expect(spy).not.toHaveBeenCalled();
    });

    it('al releer trae lo nuevo sin borrar los controles, tampoco los del par HA', () => {
      init(infra(), of(withPair()));
      component.getRouterGroup(0).patchValue(MIKROTIK_OK);
      const ha = component.getHaPairGroup(0);
      const first = Object.keys(ha.controls)[0];
      ha.get(first)!.setValue('ok');
      const before = component.form.getRawValue();

      const result = refresh(of(withPair({ networkMissing: [] })));
      expect(result.missing).toEqual([]);
      expect(component.routerDoc?.networkMissing).toEqual([]);
      expect(component.form.getRawValue()).toEqual(before);
    });

    it('si cambiaron los pares HA usa el control nuevo y deja la pantalla como estaba', () => {
      init(infra(), of(withPair()));
      const shown = component.routerDoc;
      const result = refresh(of(makeDoc({ routers: [docEntry({ assetId: 15, missing: ['url'] })], haPairs: [] })));
      expect(result.missing).toEqual(['r:15:url']);
      expect(component.routerDoc).toBe(shown);
      expect(component.haPairControls.length).toBe(1);
    });

    it('con error o sin poder leer las redes devuelve null y conserva la primera lectura', () => {
      init(infra(), of(withPair()));
      expect(refresh(throwError(() => new Error('boom')))).toBeNull();
      expect(refresh(of(withPair({ networkLoadError: true, networkMissing: [] })))).toBeNull();
      expect(component.docLoadError).toBe(false);
      expect(component.buildPayload().docCheck?.missing).toEqual(['wan']);
    });
  });
});
