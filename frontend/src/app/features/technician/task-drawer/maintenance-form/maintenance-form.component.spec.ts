import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, SimpleChange } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { MaintenanceFormComponent } from './maintenance-form.component';
import { Task } from '../../../../core/models/task.models';
import { ClientInfrastructure, InfraAsset } from '../../../../core/models/infradoc.models';
import {
  DcHealthSnapshot,
  WindowsDomainPayload,
  TerminalPayload,
} from '../../../../core/models/maintenance-log.models';

const makeTask = (type = 'WINDOWS_DOMAIN_MAINTENANCE'): Task => ({
  id: '1',
  clientId: '10',
  technicianId: '2',
  type: type as Task['type'],
  status: 'PENDING',
  scheduledDate: '2026-06-01T00:00:00.000Z',
  completedDate: null,
  odooTicketId: null,
  expirationType: null,
  createdAt: '2026-05-01T00:00:00.000Z',
});

const makeInfra = (overrides: Partial<ClientInfrastructure> = {}): ClientInfrastructure => ({
  esxiHosts: [{ assetId: 2, name: 'host1.kemini', ip: '192.168.0.104', bmcIp: '192.168.0.200', bmcType: 'iLO', os: 'VMware ESXi 7.0', make: null, model: 'HPE DL380', uri1: null, uri2: null }],
  windowsVMs: [{ assetId: 3, name: '47DC', ip: '192.168.1.18', bmcIp: null, bmcType: null, os: 'Windows Server 2019', make: null, model: null, uri1: null, uri2: null }],
  domainControllers: [],
  linuxVMs: [],
  nas: [{ assetId: 10, name: 'QNAP', ip: '192.168.1.21', bmcIp: null, bmcType: null, os: null, make: 'QNAP', model: 'TS-453D', uri1: null, uri2: null }],
  routers: [{ assetId: 1, name: 'MikroTik', ip: '192.168.99.1', bmcIp: null, bmcType: null, os: 'RouterOS', make: 'MikroTik', model: 'CCR2004', uri1: null, uri2: null }],
  ...overrides,
});

const makeDcAsset = (overrides: Partial<InfraAsset> = {}): InfraAsset => ({
  assetId: 5,
  name: 'DC01',
  ip: '192.168.1.5',
  bmcIp: null,
  bmcType: null,
  os: 'Windows Server 2022',
  make: null,
  model: null,
  uri1: null,
  uri2: null,
  ...overrides,
});

const makeDcSnapshot = (overrides: Partial<DcHealthSnapshot> = {}): DcHealthSnapshot => ({
  is_dc: true,
  dc_name: 'DC01',
  domain: 'contoso.local',
  collected_at: '2026-06-17T10:00:00Z',
  repl_healthy: true,
  repl_failures: 0,
  repl_partners: 1,
  repl_max_age_hours: 1,
  dns_test_pass: true,
  dns_service_ok: true,
  dns_srv_ok: true,
  dns_zone_count: 3,
  sysvol_state_ok: true,
  sysvol_backlog: 0,
  sysvol_replication: 'DFSR',
  warnings: [],
  ...overrides,
});

const makeVM = (overrides: Partial<InfraAsset> = {}): InfraAsset => ({
  assetId: 3, name: 'SRV-TEST', ip: null,
  bmcIp: null, bmcType: null, os: null, make: null, model: null,
  uri1: null, uri2: null,
  ...overrides,
});

describe('MaintenanceFormComponent', () => {
  let component: MaintenanceFormComponent;
  let fixture: ComponentFixture<MaintenanceFormComponent>;
  let toast: jasmine.SpyObj<ToastService>;

  const OK = { updates: 'ok', restartScript: 'ok' };

  function init(task: Task, infra: ClientInfrastructure): void {
    fixture = TestBed.createComponent(MaintenanceFormComponent);
    component = fixture.componentInstance;
    component.task = task;
    component.infrastructure = infra;
    component.ngOnChanges({
      infrastructure: new SimpleChange(undefined, infra, true),
      task: new SimpleChange(undefined, task, true),
    });
    fixture.detectChanges();
  }

  beforeEach(async () => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['warn']);
    await TestBed.configureTestingModule({
      declarations: [MaintenanceFormComponent],
      providers: [{ provide: ToastService, useValue: toast }],
      imports: [
        ReactiveFormsModule,
        NoopAnimationsModule,
        MatCheckboxModule,
        MatFormFieldModule,
        MatSelectModule,
        MatInputModule,
        MatButtonModule,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  // ── Getters condicionales ───────────────────────────────────────────────────

  describe('conditional getters', () => {
    it('hasServers should be true when windowsVMs.length > 0', () => {
      init(makeTask(), makeInfra());
      expect(component.hasServers).toBeTrue();
    });

    it('hasServers should be false when windowsVMs is empty', () => {
      init(makeTask(), makeInfra({ windowsVMs: [] }));
      expect(component.hasServers).toBeFalse();
    });

  });

  describe('allVMs getter', () => {
    it('combina windowsVMs + domainControllers + linuxVMs', () => {
      const infra = makeInfra({
        esxiHosts: [], nas: [], routers: [],
        windowsVMs:        [makeVM({ assetId: 3 })],
        domainControllers: [makeVM({ assetId: 4 })],
        linuxVMs:          [makeVM({ assetId: 7 })],
      });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);
      expect(component.allVMs).toHaveSize(3);
      expect(component.allVMs.map(v => v.assetId)).toEqual([3, 4, 7]);
    });

    it('retorna array vacío cuando no hay VMs en ninguna categoría', () => {
      const infra = makeInfra({
        esxiHosts: [], nas: [], routers: [],
        windowsVMs: [], domainControllers: [], linuxVMs: [],
      });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);
      expect(component.allVMs).toHaveSize(0);
    });
  });

  // ── buildPayload — WINDOWS_DOMAIN_MAINTENANCE ───────────────────────────────

  describe('buildPayload — WINDOWS_DOMAIN_MAINTENANCE', () => {
    it('should build WindowsDomainPayload with type WINDOWS_DOMAIN_MAINTENANCE', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      const payload = component.buildPayload() as WindowsDomainPayload;
      expect(payload.type).toBe('WINDOWS_DOMAIN_MAINTENANCE');
    });

    it('should include windows.servers with updates and restartScript per VM', () => {
      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [] });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);
      component.serverControls.at(0).patchValue({ updates: 'ok', restartScript: 'error' });
      const payload = component.buildPayload() as WindowsDomainPayload;
      expect(payload.windows.servers.length).toBe(1);
      expect(payload.windows.servers[0].serverName).toBe('47DC');
      expect(payload.windows.servers[0].updates).toBe('ok');
      expect(payload.windows.servers[0].restartScript).toBe('error');
    });

    it('should capture updates pending value', () => {
      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [] });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);
      component.serverControls.at(0).patchValue({ updates: 'pending' });
      const payload = component.buildPayload() as WindowsDomainPayload;
      expect(payload.windows.servers[0].updates).toBe('pending');
    });

    it('should include windows.domainControllers as empty array in payload', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      const payload = component.buildPayload() as WindowsDomainPayload;
      expect(Array.isArray(payload.windows.domainControllers)).toBeTrue();
    });
  });

  // ── buildPayload — TERMINAL_MAINTENANCE ─────────────────────────────────────

  describe('buildPayload — TERMINAL_MAINTENANCE', () => {
    it('should build TerminalPayload with type TERMINAL_MAINTENANCE', () => {
      init(makeTask('TERMINAL_MAINTENANCE'), makeInfra());
      const payload = component.buildPayload() as TerminalPayload;
      expect(payload.type).toBe('TERMINAL_MAINTENANCE');
    });

    it('should map checklist booleans to checks object', () => {
      init(makeTask('TERMINAL_MAINTENANCE'), makeInfra());
      component.form.patchValue({
        cleanedTemp: true, windowsUpdates: true, antivirusOk: false, diskSpace: true, licenses: false,
      });
      const payload = component.buildPayload() as TerminalPayload;
      expect(payload.checks.cleanedTemp).toBeTrue();
      expect(payload.checks.windowsUpdates).toBeTrue();
      expect(payload.checks.antivirusOk).toBeFalse();
      expect(payload.checks.diskSpace).toBeTrue();
      expect(payload.checks.licenses).toBeFalse();
    });

    it('should map network checklist to network object', () => {
      init(makeTask('TERMINAL_MAINTENANCE'), makeInfra());
      component.form.patchValue({ connectivity: true, switches: false });
      const payload = component.buildPayload() as TerminalPayload;
      expect(payload.network.connectivity).toBeTrue();
      expect(payload.network.switches).toBeFalse();
    });

    it('should also build TerminalPayload for SITE_VISIT type', () => {
      init(makeTask('SITE_VISIT'), makeInfra());
      const payload = component.buildPayload() as TerminalPayload;
      expect(payload.type).toBe('TERMINAL_MAINTENANCE');
    });
  });

  // ── buildPayload — EXPIRATION_CONTROL ───────────────────────────────────────

  describe('buildPayload — EXPIRATION_CONTROL', () => {
    it('isNotesOnlyType es true para EXPIRATION_CONTROL', () => {
      init(makeTask('EXPIRATION_CONTROL'), makeInfra());
      expect(component.isNotesOnlyType).toBeTrue();
    });

    it('isNotesOnlyType es false para otros tipos', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra());
      expect(component.isNotesOnlyType).toBeFalse();
    });

    it('should build ExpirationControlPayload with solo notes, sin servers ni domainControllers', () => {
      init(makeTask('EXPIRATION_CONTROL'), makeInfra());
      component.form.patchValue({ notes: 'Licencia renovada por 1 año.' });
      const payload = component.buildPayload() as any;
      expect(payload).toEqual({ type: 'EXPIRATION_CONTROL', notes: 'Licencia renovada por 1 año.' });
    });

    it('patchFormFromPayload rellena notes desde un ExpirationControlPayload guardado', () => {
      init(makeTask('EXPIRATION_CONTROL'), makeInfra());
      component.savedPayload = { type: 'EXPIRATION_CONTROL', notes: 'Dominio renovado.' } as any;
      component.ngOnChanges({ savedPayload: new SimpleChange(null, component.savedPayload, false) });
      expect(component.form.get('notes')?.value).toBe('Dominio renovado.');
    });
  });

  // ── Outputs ─────────────────────────────────────────────────────────────────

  describe('outputs', () => {
    it('should emit requestComplete with payload on submit()', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      const emitted: (WindowsDomainPayload | TerminalPayload | { type: string })[] = [];
      component.requestComplete.subscribe(p => emitted.push(p));
      component.serverControls.at(0).patchValue(OK);
      component.submit();
      expect(emitted.length).toBe(1);
      expect(emitted[0].type).toBe('WINDOWS_DOMAIN_MAINTENANCE');
    });

    it('should emit requestNotDone on submitNotDone()', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra());
      let emitted = false;
      component.requestNotDone.subscribe(() => (emitted = true));
      component.submitNotDone();
      expect(emitted).toBeTrue();
    });

    it('should NOT inject logsService or tasksService — solo emite eventos', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra());
      expect(component).toBeTruthy();
      expect((component as any).logsService).toBeUndefined();
      expect((component as any).tasksService).toBeUndefined();
    });
  });

  // ── ngOnChanges ─────────────────────────────────────────────────────────────

  describe('ngOnChanges', () => {
    it('should rebuild serverControls when infrastructure input changes', () => {
      const infra1 = makeInfra({ windowsVMs: [{ assetId: 1, name: 'VM-A', ip: null, bmcIp: null, bmcType: null, os: 'Windows Server 2019', make: null, model: null, uri1: null, uri2: null }] });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra1);
      expect(component.serverControls.length).toBe(1);

      const infra2: ClientInfrastructure = {
        ...infra1,
        windowsVMs: [
          { assetId: 1, name: 'VM-A', ip: null, bmcIp: null, bmcType: null, os: 'Windows Server 2019', make: null, model: null, uri1: null, uri2: null },
          { assetId: 2, name: 'VM-B', ip: null, bmcIp: null, bmcType: null, os: 'Windows Server 2022', make: null, model: null, uri1: null, uri2: null },
        ],
      };
      component.infrastructure = infra2;
      component.ngOnChanges({ infrastructure: { currentValue: infra2, previousValue: infra1, firstChange: false, isFirstChange: () => false } });

      expect(component.serverControls.length).toBe(2);
    });
  });

  // ── readOnly input ───────────────────────────────────────────────────────────

  describe('readOnly input', () => {
    function initWithReadOnly(
      task: Task,
      infra: ClientInfrastructure,
      readOnly: boolean,
    ): void {
      fixture = TestBed.createComponent(MaintenanceFormComponent);
      component = fixture.componentInstance;
      component.task = task;
      component.infrastructure = infra;
      component.readOnly = readOnly;
      component.ngOnChanges({
        infrastructure: new SimpleChange(undefined, infra, true),
        task: new SimpleChange(undefined, task, true),
      });
      fixture.detectChanges();
    }

    it('should disable the FormGroup when readOnly is true on init', () => {
      initWithReadOnly(
        makeTask('WINDOWS_DOMAIN_MAINTENANCE'),
        makeInfra({ esxiHosts: [], nas: [], routers: [] }),
        true,
      );
      expect(component.form.disabled).toBeTrue();
    });

    it('should keep the FormGroup enabled when readOnly is false on init', () => {
      initWithReadOnly(
        makeTask('WINDOWS_DOMAIN_MAINTENANCE'),
        makeInfra({ esxiHosts: [], nas: [], routers: [] }),
        false,
      );
      expect(component.form.disabled).toBeFalse();
    });

    it('should disable the FormGroup when readOnly changes to true after init', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      expect(component.form.disabled).toBeFalse();

      component.readOnly = true;
      component.ngOnChanges({
        readOnly: new SimpleChange(false, true, false),
      });

      expect(component.form.disabled).toBeTrue();
    });

    it('should enable the FormGroup when readOnly changes to false after being true', () => {
      initWithReadOnly(
        makeTask('WINDOWS_DOMAIN_MAINTENANCE'),
        makeInfra({ esxiHosts: [], nas: [], routers: [] }),
        true,
      );
      expect(component.form.disabled).toBeTrue();

      component.readOnly = false;
      component.ngOnChanges({
        readOnly: new SimpleChange(true, false, false),
      });

      expect(component.form.disabled).toBeFalse();
    });

    it('should patch savedPayload values and still disable form when readOnly is true', () => {
      fixture = TestBed.createComponent(MaintenanceFormComponent);
      component = fixture.componentInstance;
      const task = makeTask('WINDOWS_DOMAIN_MAINTENANCE');
      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [] });
      const savedPayload: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: { servers: [], domainControllers: [] },
      };
      component.task = task;
      component.infrastructure = infra;
      component.savedPayload = savedPayload;
      component.readOnly = true;
      component.ngOnChanges({
        infrastructure: new SimpleChange(undefined, infra, true),
        savedPayload: new SimpleChange(undefined, savedPayload, true),
      });
      fixture.detectChanges();

      expect(component.form.disabled).toBeTrue();
    });
  });

  // ── serverRowState ───────────────────────────────────────────────────────────

  describe('serverRowState', () => {
    it('retorna ok cuando updates y restartScript son ok', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      component.serverControls.at(0).patchValue({ updates: 'ok', restartScript: 'ok' });
      expect(component.serverRowState(0)).toBe('ok');
    });

    it('retorna warn cuando updates es pending y restartScript es ok', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      component.serverControls.at(0).patchValue({ updates: 'pending', restartScript: 'ok' });
      expect(component.serverRowState(0)).toBe('warn');
    });

    it('retorna warn cuando updates es ok y restartScript es no_task', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      component.serverControls.at(0).patchValue({ updates: 'ok', restartScript: 'no_task' });
      expect(component.serverRowState(0)).toBe('warn');
    });

    it('retorna crit cuando updates es failed', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      component.serverControls.at(0).patchValue({ updates: 'failed', restartScript: 'ok' });
      expect(component.serverRowState(0)).toBe('crit');
    });

    it('retorna crit cuando restartScript es error', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      component.serverControls.at(0).patchValue({ updates: 'ok', restartScript: 'error' });
      expect(component.serverRowState(0)).toBe('crit');
    });

    it('retorna crit cuando ambos son crit', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      component.serverControls.at(0).patchValue({ updates: 'failed', restartScript: 'error' });
      expect(component.serverRowState(0)).toBe('crit');
    });
  });

  // ── summary getters ──────────────────────────────────────────────────────────

  describe('summary getters', () => {
    function makeMultiVMInfra(): ClientInfrastructure {
      return makeInfra({
        esxiHosts: [], nas: [], routers: [],
        windowsVMs: [
          { assetId: 1, name: 'SRV-A', ip: null, bmcIp: null, bmcType: null, os: null, make: null, model: null, uri1: null, uri2: null },
          { assetId: 2, name: 'SRV-B', ip: null, bmcIp: null, bmcType: null, os: null, make: null, model: null, uri1: null, uri2: null },
          { assetId: 3, name: 'SRV-C', ip: null, bmcIp: null, bmcType: null, os: null, make: null, model: null, uri1: null, uri2: null },
        ],
      });
    }

    it('summaryOk cuenta servidores con ambos campos en ok', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeMultiVMInfra());
      component.serverControls.at(0).patchValue({ updates: 'ok',     restartScript: 'ok'   });
      component.serverControls.at(1).patchValue({ updates: 'ok',     restartScript: 'ok'   });
      component.serverControls.at(2).patchValue({ updates: 'pending', restartScript: 'ok'  });
      expect(component.summaryOk).toBe(2);
    });

    it('summaryWarn cuenta servidores con estado warn', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeMultiVMInfra());
      component.serverControls.at(0).patchValue({ updates: 'ok',      restartScript: 'ok'      });
      component.serverControls.at(1).patchValue({ updates: 'pending', restartScript: 'ok'      });
      component.serverControls.at(2).patchValue({ updates: 'ok',      restartScript: 'no_task' });
      expect(component.summaryWarn).toBe(2);
    });

    it('summaryCrit cuenta servidores con estado crit', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeMultiVMInfra());
      component.serverControls.at(0).patchValue({ updates: 'failed', restartScript: 'ok'   });
      component.serverControls.at(1).patchValue({ updates: 'ok',     restartScript: 'error' });
      component.serverControls.at(2).patchValue({ updates: 'ok',     restartScript: 'ok'   });
      expect(component.summaryCrit).toBe(2);
    });
  });

  // ── Domain controllers (DC health snapshot) ─────────────────────────────────

  describe('domain controllers', () => {
    it('hasDomainControllers is false when domainControllers is empty', () => {
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }));
      expect((component as any).hasDomainControllers).toBeFalse();
    });

    it('hasDomainControllers is true when domainControllers has entries', () => {
      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [], domainControllers: [makeDcAsset()] });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);
      expect((component as any).hasDomainControllers).toBeTrue();
    });

    it('dcControls has one FormGroup per DC', () => {
      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [], domainControllers: [makeDcAsset(), makeDcAsset({ assetId: 6, name: 'DC02' })] });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);
      expect((component as any).dcControls.length).toBe(2);
    });

    it('buildPayload incluye snapshot del DC cuando rawJson es JSON válido con is_dc true', () => {
      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [], domainControllers: [makeDcAsset()] });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);

      const snapshot = makeDcSnapshot();
      (component as any).dcControls.at(0).patchValue({ rawJson: JSON.stringify(snapshot) });

      const payload = component.buildPayload() as WindowsDomainPayload;
      expect(payload.windows.domainControllers.length).toBe(1);
      expect(payload.windows.domainControllers[0].dc_name).toBe('DC01');
      expect(payload.windows.domainControllers[0].is_dc).toBeTrue();
    });

    it('buildPayload omite DC cuando rawJson está vacío', () => {
      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [], domainControllers: [makeDcAsset()] });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);
      // rawJson defaults to '' — no value set

      const payload = component.buildPayload() as WindowsDomainPayload;
      expect(payload.windows.domainControllers).toEqual([]);
    });

    it('buildPayload omite DC cuando rawJson es JSON malformado', () => {
      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [], domainControllers: [makeDcAsset()] });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);
      (component as any).dcControls.at(0).patchValue({ rawJson: '{ invalid }' });

      const payload = component.buildPayload() as WindowsDomainPayload;
      expect(payload.windows.domainControllers).toEqual([]);
    });

    it('patchFormFromPayload rellena rawJson del DC con JSON del snapshot guardado', () => {
      const snapshot = makeDcSnapshot();
      const saved: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: {
          servers: [],
          domainControllers: [snapshot],
        },
      };

      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [], domainControllers: [makeDcAsset()] });
      // Use initWithSavedPayload pattern
      fixture = TestBed.createComponent(MaintenanceFormComponent);
      component = fixture.componentInstance;
      component.task = makeTask('WINDOWS_DOMAIN_MAINTENANCE');
      component.infrastructure = infra;
      component.savedPayload = saved;
      const changes: { [k: string]: any } = {
        infrastructure: new SimpleChange(undefined, infra, true),
        task: new SimpleChange(undefined, makeTask('WINDOWS_DOMAIN_MAINTENANCE'), true),
        savedPayload: new SimpleChange(undefined, saved, true),
      };
      component.ngOnChanges(changes);
      fixture.detectChanges();

      const rawJson = (component as any).dcControls.at(0).get('rawJson')?.value;
      const parsed = JSON.parse(rawJson);
      expect(parsed.dc_name).toBe('DC01');
      expect(parsed.is_dc).toBeTrue();
    });

    it('windows.servers no incluye rebootScript en ningún entry', () => {
      const infra = makeInfra({ esxiHosts: [], nas: [], routers: [] });
      init(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), infra);
      const payload = component.buildPayload() as WindowsDomainPayload;
      const server = payload.windows.servers[0] as any;
      expect(server.rebootScript).toBeUndefined();
    });
  });

  // ── patchFormFromPayload ─────────────────────────────────────────────────────

  describe('patchFormFromPayload via savedPayload input', () => {
    function initWithSavedPayload(
      task: Task,
      infra: ClientInfrastructure,
      savedPayload: WindowsDomainPayload | TerminalPayload | null,
    ): void {
      fixture = TestBed.createComponent(MaintenanceFormComponent);
      component = fixture.componentInstance;
      component.task = task;
      component.infrastructure = infra;
      component.savedPayload = savedPayload;
      const changes: { [k: string]: any } = {
        infrastructure: new SimpleChange(undefined, infra, true),
        task: new SimpleChange(undefined, task, true),
      };
      if (savedPayload !== null) {
        changes['savedPayload'] = new SimpleChange(undefined, savedPayload, true);
      }
      component.ngOnChanges(changes);
      fixture.detectChanges();
    }

    it('parchea dcdiag — campo eliminado, domainControllers se maneja por DcHealthCardComponent', () => {
      const saved: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: { servers: [], domainControllers: [] },
      };
      initWithSavedPayload(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }), saved);
      expect(component.form).toBeTruthy(); // formulario construido sin errores
    });

    it('parchea updates del servidor correcto usando serverId', () => {
      // makeInfra tiene windowsVMs[0].assetId = 3
      const saved: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: {
          servers: [{ serverId: 3, serverName: '47DC', updates: 'pending', restartScript: 'ok' }],
          domainControllers: [],
        },
      };
      initWithSavedPayload(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }), saved);

      expect(component.serverControls.at(0).get('updates')?.value).toBe('pending');
    });

    it('ignora entrada guardada si el serverId no está en la infra actual', () => {
      // infra tiene assetId 3; payload tiene serverId 999 (no existe)
      const saved: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: {
          servers: [{ serverId: 999, serverName: 'OldServer', updates: 'failed', restartScript: 'ok' }],
          domainControllers: [],
        },
      };
      initWithSavedPayload(makeTask('WINDOWS_DOMAIN_MAINTENANCE'), makeInfra({ esxiHosts: [], nas: [], routers: [] }), saved);

      // el control en index 0 (assetId 3) mantiene el default
      expect(component.serverControls.at(0).get('updates')?.value).toBeNull();
    });

    it('parchea TerminalPayload correctamente', () => {
      const saved: TerminalPayload = {
        type: 'TERMINAL_MAINTENANCE',
        checks: { cleanedTemp: true, windowsUpdates: true, antivirusOk: false, diskSpace: true, licenses: false },
        network: { connectivity: true, switches: false },
        observations: 'pantalla rota en terminal 3',
      };
      initWithSavedPayload(makeTask('TERMINAL_MAINTENANCE'), makeInfra(), saved);

      expect(component.form.get('cleanedTemp')?.value).toBeTrue();
      expect(component.form.get('antivirusOk')?.value).toBeFalse();
      expect(component.form.get('connectivity')?.value).toBeTrue();
      expect(component.form.get('switches')?.value).toBeFalse();
      expect(component.form.get('observations')?.value).toBe('pantalla rota en terminal 3');
    });

    it('no modifica el formulario cuando savedPayload es null', () => {
      initWithSavedPayload(
        makeTask('WINDOWS_DOMAIN_MAINTENANCE'),
        makeInfra({ esxiHosts: [], nas: [], routers: [] }),
        null,
      );

      // defaults intactos
      expect(component.serverControls.at(0).get('updates')?.value).toBeNull();
    });

    it('parchea restartScript del servidor desde payload guardado', () => {
      const saved: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: {
          servers: [{ serverId: 3, serverName: '47DC', updates: 'ok', restartScript: 'no_task' }],
          domainControllers: [],
        },
      };
      initWithSavedPayload(
        makeTask('WINDOWS_DOMAIN_MAINTENANCE'),
        makeInfra({ esxiHosts: [], nas: [], routers: [] }),
        saved,
      );
      expect(component.serverControls.at(0).get('restartScript')?.value).toBe('no_task');
    });

    it('restartScript queda sin controlar cuando no está en el payload guardado', () => {
      const saved: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: {
          servers: [{ serverId: 3, serverName: '47DC', updates: 'pending', restartScript: undefined as any }],
          domainControllers: [],
        },
      };
      initWithSavedPayload(
        makeTask('WINDOWS_DOMAIN_MAINTENANCE'),
        makeInfra({ esxiHosts: [], nas: [], routers: [] }),
        saved,
      );
      expect(component.serverControls.at(0).get('restartScript')?.value).toBeNull();
    });
  });


  // ── Control por equipo ───────────────────────────────────────────────────────

  describe('control por equipo', () => {
    const DC_JSON = JSON.stringify(makeDcSnapshot());
    const winTask = makeTask('WINDOWS_DOMAIN_MAINTENANCE');
    const withDc = (): ClientInfrastructure => makeInfra({ domainControllers: [makeDcAsset()] });
    const payload = (): WindowsDomainPayload => component.buildPayload() as WindowsDomainPayload;

    function submitted(): number {
      let count = 0;
      component.requestComplete.subscribe(() => count++);
      component.submit();
      return count;
    }

    it('arranca sin controlar', () => {
      init(winTask, makeInfra());
      expect(component.serverControls.at(0).value).toEqual(
        { updates: null, restartScript: null, notChecked: false, notCheckedReason: '' });
      expect(component.serverRowState(0)).toBe('na');
      expect(component.summaryUnchecked).toBe(1);
      expect(component.summaryOk).toBe(0);
    });

    it('"No se pudo controlar" se ve como advertencia', () => {
      init(winTask, makeInfra());
      component.serverControls.at(0).patchValue({ notChecked: true });
      expect(component.serverRowState(0)).toBe('warn');
    });

    it('los DC van en servers con isDc', () => {
      init(winTask, withDc());
      component.dcControls.at(0).patchValue({ updates: 'pending', restartScript: 'ok' });
      expect(payload().windows.servers[1]).toEqual(
        { serverId: 5, serverName: 'DC01', isDc: true, updates: 'pending', restartScript: 'ok' });
    });

    it('notChecked descarta los valores previos y guarda el motivo sin espacios', () => {
      init(winTask, makeInfra());
      component.serverControls.at(0).patchValue({ ...OK, notChecked: true, notCheckedReason: '  apagado ' });
      expect(payload().windows.servers[0]).toEqual({
        serverId: 3, serverName: '47DC', updates: null, restartScript: null, notChecked: true, notCheckedReason: 'apagado',
      });
    });

    it('el snapshot guarda el assetId del DC; si no es DC o no se pudo controlar no se guarda', () => {
      init(winTask, withDc());
      component.dcControls.at(0).patchValue({ rawJson: DC_JSON });
      expect(payload().windows.domainControllers[0].assetId).toBe(5);
      component.dcControls.at(0).patchValue({ notChecked: true });
      expect(payload().windows.domainControllers).toEqual([]);
      component.dcControls.at(0).patchValue({ notChecked: false, rawJson: '{"is_dc":false}' });
      expect(payload().windows.domainControllers).toEqual([]);
    });

    it('al reabrir, el snapshot y los campos vuelven a su DC', () => {
      const infra = makeInfra({ domainControllers: [makeDcAsset(), makeDcAsset({ assetId: 6, name: 'DC02' })] });
      init(winTask, infra);
      const saved: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: {
          servers: [
            { serverId: 3, serverName: '47DC', updates: null, restartScript: null, notChecked: true, notCheckedReason: 'apagado' },
            { serverId: 6, serverName: 'DC02', isDc: true, updates: 'failed', restartScript: 'ok' },
          ],
          domainControllers: [makeDcSnapshot({ assetId: 6, dc_name: 'DC02' })],
        },
      };
      component.savedPayload = saved;
      component.ngOnChanges({ savedPayload: new SimpleChange(null, saved, false) });
      expect(component.serverControls.at(0).value.notCheckedReason).toBe('apagado');
      expect(component.serverControls.at(0).value.notChecked).toBeTrue();
      expect(component.dcControls.at(0).value.rawJson).toBe('');
      expect(component.dcControls.at(1).value.updates).toBe('failed');
      expect(JSON.parse(component.dcControls.at(1).value.rawJson).dc_name).toBe('DC02');
      expect(component.dcControls.at(1).value.rawJson).not.toContain('assetId');
    });

    it('submit incompleto no emite y nombra los equipos', () => {
      init(winTask, withDc());
      expect(submitted()).toBe(0);
      expect(component.submitAttempted).toBeTrue();
      expect(toast.warn).toHaveBeenCalledOnceWith('Falta controlar: 47DC, DC01');
    });

    it('submit con motivo en blanco no emite', () => {
      init(winTask, makeInfra());
      component.serverControls.at(0).patchValue({ notChecked: true, notCheckedReason: '   ' });
      expect(submitted()).toBe(0);
      expect(toast.warn).toHaveBeenCalledOnceWith('Falta controlar: 47DC');
    });

    it('tarea cerrada con log viejo: muestra lo guardado, sin marcar faltantes', () => {
      const infra = withDc();
      const saved: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: {
          servers: [{ serverId: 3, serverName: '47DC', updates: 'pending', restartScript: 'ok' }],
          domainControllers: [makeDcSnapshot()],
        },
      };
      fixture = TestBed.createComponent(MaintenanceFormComponent);
      component = fixture.componentInstance;
      Object.assign(component, { task: winTask, infrastructure: infra, savedPayload: saved, readOnly: true });
      component.ngOnChanges({ infrastructure: new SimpleChange(undefined, infra, true) });
      fixture.detectChanges();
      expect(component.serverRowState(0)).toBe('warn');
      expect(component.summaryWarn).toBe(1);
      expect(JSON.parse(component.dcControls.at(0).getRawValue().rawJson).dc_name).toBe('DC01');
      expect(component.dcControls.at(0).getRawValue().updates).toBeNull();
      expect(component.form.disabled).toBeTrue();
      expect(toast.warn).not.toHaveBeenCalled();
    });

    it('un DC sin JSON válido falta, salvo que no se haya podido controlar', () => {
      init(winTask, withDc());
      component.serverControls.at(0).patchValue(OK);
      component.dcControls.at(0).patchValue(OK);
      expect(component.missingNames).toEqual(['DC01']);
      component.dcControls.at(0).patchValue({ rawJson: '{mal' });
      expect(component.missingNames).toEqual(['DC01']);
      component.dcControls.at(0).patchValue({ notChecked: true, notCheckedReason: 'sin acceso' });
      expect(component.missingNames).toEqual([]);
    });

    it('cliente solo con DC: completa con todo cargado', () => {
      init(winTask, makeInfra({ windowsVMs: [], domainControllers: [makeDcAsset()] }));
      expect(fixture.nativeElement.textContent).not.toContain('No hay activos registrados');
      component.dcControls.at(0).patchValue({ ...OK, rawJson: DC_JSON });
      expect(submitted()).toBe(1);
      expect(toast.warn).not.toHaveBeenCalled();
    });

    it('sin servidores ni DC no completa', () => {
      init(winTask, makeInfra({ windowsVMs: [] }));
      expect(submitted()).toBe(0);
      expect(toast.warn).toHaveBeenCalledOnceWith('InfraDoc no devolvió servidores Windows para este cliente');
    });

    it('guardar progreso siempre emite y avisa si un JSON no se guardó', () => {
      init(winTask, withDc());
      let saves = 0;
      component.requestSave.subscribe(() => saves++);
      component.save();
      expect(toast.warn).not.toHaveBeenCalled();
      component.dcControls.at(0).patchValue({ rawJson: '{mal' });
      component.save();
      expect(saves).toBe(2);
      expect(toast.warn).toHaveBeenCalledOnceWith('El JSON de DC01 no es válido y no se guardó');
    });

    it('visitas: sin lista de servidores ni bloqueo', () => {
      init(makeTask('SITE_VISIT'), withDc());
      expect(fixture.nativeElement.querySelector('.mf-srv-list')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-dc-health-card')).toBeNull();
      expect(submitted()).toBe(1);
    });
  });
});
