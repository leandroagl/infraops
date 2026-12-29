import { of, Subject, throwError } from 'rxjs';
import { ServerHostFormComponent } from './server-host-form.component';
import { ClientInfrastructure, InfraAsset } from '../../../../core/models/infradoc.models';
import { BmcEntry, ServerHostPayload, VmwareHealthResult } from '../../../../core/models/maintenance-log.models';
import { Task } from '../../../../core/models/task.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { ServerDoc } from '../../../../core/models/server-doc.models';

const makeDoc = (o: Partial<ServerDoc> = {}): ServerDoc => ({
  assetId: 1, name: 'esxi01', kind: 'esxi',
  make: 'Dell', model: 'R740', os: 'VMware ESXi 8.0', serial: 'X1',
  cpu: null, ramGb: '64', storage: 'RAID5',
  purchaseDate: '2022-01-01', warrantyExpire: '2027-01-01',
  primaryIp: '10.0.0.1', primaryIfaceName: 'vmk0', bmcIp: '10.0.0.2', bmcType: 'iDRAC',
  vmwareUrl: { url: 'https://x:344', port: 344 }, bmcUrl: { url: 'https://x:694', port: 694 },
  linkedVms: ['SQL02'], missing: ['cpu'], warnings: [], infradocUrl: 'https://doc/agent/asset.php',
  ...o,
});

const makeTask = (): Task => ({
  id: '1', clientId: '10', technicianId: '2',
  type: 'SERVER_HOST_MAINTENANCE', status: 'PENDING',
  scheduledDate: '2026-06-01T00:00:00.000Z',
  completedDate: null, odooTicketId: null, expirationType: null,
  createdAt: '2026-05-01T00:00:00.000Z',
});

const makeHost = (overrides: Partial<InfraAsset> = {}): InfraAsset => ({
  assetId: 1, name: 'esxi01', ip: '192.168.1.10',
  bmcIp: null, bmcType: null, os: null, make: null, model: null,
  uri1: 'esxi.cliente.com:344', uri2: null,
  ...overrides,
});

const makeWinHost = (overrides: Partial<InfraAsset> = {}): InfraAsset =>
  makeHost({ assetId: 2, name: 'srv-win01', os: 'Windows Server 2019', uri1: null, ...overrides });

const makeInfra = (hosts: InfraAsset[] = [makeHost()]): ClientInfrastructure => ({
  esxiHosts: hosts, windowsVMs: [], domainControllers: [], linuxVMs: [], nas: [], routers: [],
});

const MOCK_RESULT: VmwareHealthResult = {
  host: {
    name: 'esxi01', esxiVersion: '7.0.3', uptimeHours: 100,
    cpuUsagePct: 20, memUsagePct: 50,
    overallStatus: 'green', hardwareAlerts: [],
  },
  datastores: [],
  vms: { poweredOn: 1, poweredOff: 0, suspended: 0, snapshotTotal: 0, snapshots: [], toolsNotOk: 0 },
  network: { vswitchErrors: [], nicsFailed: [], nicsOnline: [] },
  collectedAt: '2026-06-29T00:00:00Z',
};

describe('ServerHostFormComponent', () => {
  let component: ServerHostFormComponent;
  let mockVmwareApi: { healthCheck: jasmine.Spy };
  let toast: jasmine.SpyObj<ToastService>;
  let mockInfradoc: { getServerDoc: jasmine.Spy; probeAccess: jasmine.Spy };

  beforeEach(() => {
    mockVmwareApi = { healthCheck: jasmine.createSpy('healthCheck') };
    mockInfradoc = {
      getServerDoc: jasmine.createSpy('getServerDoc').and.returnValue(of([])),
      probeAccess: jasmine.createSpy('probeAccess').and.returnValue(of([])),
    };
    toast = jasmine.createSpyObj('ToastService', ['warn']);
    component = new ServerHostFormComponent(mockVmwareApi as any, mockInfradoc as any, toast);
    component.task = makeTask();
    component.infrastructure = makeInfra();
    component.ngOnChanges({ infrastructure: {} as any });
  });

  const setInfra = (...hosts: InfraAsset[]): void => {
    component.infrastructure = makeInfra(hosts);
    component.ngOnChanges({ infrastructure: {} as any });
  };

  // ── isWindowsHost ──────────────────────────────────────────────────────────

  describe('isWindowsHost()', () => {
    it('retorna true cuando os empieza con "Windows"', () => {
      expect(component.isWindowsHost(makeWinHost())).toBe(true);
    });

    it('es case-insensitive', () => {
      expect(component.isWindowsHost(makeHost({ os: 'windows server 2022' }))).toBe(true);
    });

    it('retorna false cuando os es VMware ESXi', () => {
      expect(component.isWindowsHost(makeHost({ os: 'VMware ESXi 7.0' }))).toBe(false);
    });

    it('retorna false cuando os es null', () => {
      expect(component.isWindowsHost(makeHost({ os: null }))).toBe(false);
    });
  });

  // ── ngOnChanges — initWindowsControls ─────────────────────────────────────

  describe('ngOnChanges — infrastructure', () => {
    it('crea controles para hosts Windows', () => {
      component.infrastructure = makeInfra([makeWinHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
      expect(component.windowsControls.has(2)).toBe(true);
    });

    it('no crea controles para hosts VMware', () => {
      expect(component.windowsControls.has(1)).toBe(false);
    });

    it('inicializa updates y restartScript sin controlar', () => {
      component.infrastructure = makeInfra([makeWinHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
      const ctrl = component.windowsControls.get(2)!;
      expect(ctrl.get('updates')!.value).toBeNull();
      expect(ctrl.get('restartScript')!.value).toBeNull();
    });

    it('reinicia controles al cambiar infrastructure', () => {
      component.infrastructure = makeInfra([makeWinHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
      component.infrastructure = makeInfra([makeHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
      expect(component.windowsControls.size).toBe(0);
    });
  });

  // ── buildPayload — hosts VMware ────────────────────────────────────────────

  describe('buildPayload() — hosts VMware', () => {
    it('retorna payload con type SERVER_HOST_MAINTENANCE', () => {
      expect(component.buildPayload().type).toBe('SERVER_HOST_MAINTENANCE');
    });

    it('incluye vmwareCheck null cuando no se ejecutó el check', () => {
      const payload = component.buildPayload();
      expect(payload.esxiHosts[0].vmwareCheck).toBeNull();
    });

    it('incluye vmwareCheck cuando el resultado está disponible', () => {
      component.vmwareResults.set(1, MOCK_RESULT);
      expect(component.buildPayload().esxiHosts[0].vmwareCheck).toEqual(MOCK_RESULT);
    });

    it('mapea un entry por cada host VMware', () => {
      component.infrastructure = makeInfra([makeHost(), makeHost({ assetId: 3, name: 'esxi02' })]);
      component.ngOnChanges({ infrastructure: {} as any });
      expect(component.buildPayload().esxiHosts).toHaveSize(2);
    });

    it('no incluye windowsHosts cuando no hay hosts Windows', () => {
      expect(component.buildPayload().windowsHosts).toBeUndefined();
    });

    it('incluye notes cuando tiene valor', () => {
      component.notesControl.setValue('revisar próxima semana');
      expect(component.buildPayload().notes).toBe('revisar próxima semana');
    });

    it('omite notes cuando está vacío', () => {
      component.notesControl.setValue('');
      expect(component.buildPayload().notes).toBeUndefined();
    });

    it('incluye bmc array con un entry por cada host', () => {
      const payload = component.buildPayload();
      expect(payload.bmc).toHaveSize(1);
      expect(payload.bmc![0].hostId).toBe(1);
    });

    it('el bmc sin tocar va sin controlar', () => {
      expect(component.buildPayload().bmc![0].alertStatus).toBeNull();
    });

    it('refleja cambios de BMC en el payload cuando onBmcChange es llamado', () => {
      const entry: BmcEntry = { hostId: 1, hostName: 'esxi01', alertStatus: 'alerta', alertCategories: ['fan'] };
      component.onBmcChange(entry);
      const bmc = component.buildPayload().bmc![0];
      expect(bmc.alertStatus).toBe('alerta');
      expect(bmc.alertCategories).toEqual(['fan']);
    });
  });

  // ── buildPayload — hosts Windows ───────────────────────────────────────────

  describe('buildPayload() — hosts Windows', () => {
    beforeEach(() => {
      component.infrastructure = makeInfra([makeWinHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
    });

    it('el host Windows NO aparece en esxiHosts', () => {
      expect(component.buildPayload().esxiHosts).toHaveSize(0);
    });

    it('el host Windows aparece en windowsHosts', () => {
      const payload = component.buildPayload();
      expect(payload.windowsHosts).toHaveSize(1);
    });

    it('windowsHost tiene serverId y serverName correctos', () => {
      const win = component.buildPayload().windowsHosts![0];
      expect(win.serverId).toBe(2);
      expect(win.serverName).toBe('srv-win01');
    });

    it('windowsHost sin tocar va sin controlar', () => {
      const win = component.buildPayload().windowsHosts![0];
      expect(win.updates).toBeNull();
      expect(win.restartScript).toBeNull();
    });

    it('windowsHost refleja el valor del control cuando se modifica', () => {
      component.windowsControls.get(2)!.patchValue({ updates: 'failed' });
      expect(component.buildPayload().windowsHosts![0].updates).toBe('failed');
    });

    it('windowsHost refleja restartScript cuando se modifica', () => {
      component.windowsControls.get(2)!.patchValue({ restartScript: 'error' });
      expect(component.buildPayload().windowsHosts![0].restartScript).toBe('error');
    });

    it('el bmc entry se incluye igual para hosts Windows', () => {
      const bmc = component.buildPayload().bmc!;
      expect(bmc).toHaveSize(1);
      expect(bmc[0].hostId).toBe(2);
    });
  });

  // ── buildPayload — infraestructura mixta ───────────────────────────────────

  describe('buildPayload() — infraestructura mixta', () => {
    beforeEach(() => {
      component.infrastructure = makeInfra([makeHost(), makeWinHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
    });

    it('separa correctamente VMware de Windows en el payload', () => {
      const payload = component.buildPayload();
      expect(payload.esxiHosts).toHaveSize(1);
      expect(payload.windowsHosts).toHaveSize(1);
    });

    it('el host VMware va a esxiHosts con su assetId', () => {
      expect(component.buildPayload().esxiHosts[0].assetId).toBe(1);
    });

    it('el host Windows va a windowsHosts con su serverId', () => {
      expect(component.buildPayload().windowsHosts![0].serverId).toBe(2);
    });

    it('bmc incluye ambos hosts', () => {
      expect(component.buildPayload().bmc).toHaveSize(2);
    });
  });

  // ── windowsCardState ────────────────────────────────────────────────────────

  describe('windowsCardState()', () => {
    beforeEach(() => {
      component.infrastructure = makeInfra([makeWinHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
    });

    it('retorna "info" sin controlar', () => {
      expect(component.windowsCardState(2)).toBe('info');
    });

    it('retorna "ok" cuando ambos controles son ok', () => {
      component.windowsControls.get(2)!.patchValue({ updates: 'ok', restartScript: 'ok' });
      expect(component.windowsCardState(2)).toBe('ok');
    });

    it('retorna "warn" cuando updates es "pending"', () => {
      component.windowsControls.get(2)!.patchValue({ updates: 'pending', restartScript: 'ok' });
      expect(component.windowsCardState(2)).toBe('warn');
    });

    it('retorna "warn" cuando restartScript es "no_task"', () => {
      component.windowsControls.get(2)!.patchValue({ updates: 'ok', restartScript: 'no_task' });
      expect(component.windowsCardState(2)).toBe('warn');
    });

    it('retorna "crit" cuando updates es "failed"', () => {
      component.windowsControls.get(2)!.patchValue({ updates: 'failed' });
      expect(component.windowsCardState(2)).toBe('crit');
    });

    it('retorna "crit" cuando restartScript es "error"', () => {
      component.windowsControls.get(2)!.patchValue({ restartScript: 'error' });
      expect(component.windowsCardState(2)).toBe('crit');
    });

    it('crit tiene prioridad sobre warn', () => {
      component.windowsControls.get(2)!.patchValue({ updates: 'failed' });
      component.windowsControls.get(2)!.patchValue({ restartScript: 'no_task' });
      expect(component.windowsCardState(2)).toBe('crit');
    });
  });

  // ── onRunCheck ─────────────────────────────────────────────────────────────

  describe('onRunCheck()', () => {
    it('agrega assetId a loadingHosts mientras espera respuesta', () => {
      mockVmwareApi.healthCheck.and.returnValue(new Subject());
      component.onRunCheck(1);
      expect(component.loadingHosts.has(1)).toBe(true);
    });

    it('almacena resultado en vmwareResults y elimina de loadingHosts al tener éxito', () => {
      mockVmwareApi.healthCheck.and.returnValue(of(MOCK_RESULT));
      component.onRunCheck(1);
      expect(component.vmwareResults.get(1)).toEqual(MOCK_RESULT);
      expect(component.loadingHosts.has(1)).toBe(false);
    });

    it('almacena error en hostErrors y elimina de loadingHosts al fallar', () => {
      mockVmwareApi.healthCheck.and.returnValue(
        throwError(() => ({ error: { message: 'Host inaccesible' } })),
      );
      component.onRunCheck(1);
      expect(component.hostErrors.get(1)).toBe('Host inaccesible');
      expect(component.loadingHosts.has(1)).toBe(false);
    });

    it('pide el control por assetId (la URL la resuelve el backend desde InfraDoc)', () => {
      mockVmwareApi.healthCheck.and.returnValue(new Subject());
      component.onRunCheck(7);
      expect(mockVmwareApi.healthCheck).toHaveBeenCalledWith(7);
    });

    it('limpia error previo al re-ejecutar', () => {
      component.hostErrors.set(1, 'error anterior');
      mockVmwareApi.healthCheck.and.returnValue(new Subject());
      component.onRunCheck(1);
      expect(component.hostErrors.has(1)).toBe(false);
    });
  });

  // ── ngOnChanges — restoreFromPayload ──────────────────────────────────────

  describe('ngOnChanges — restoreFromPayload', () => {
    it('restaura vmwareResults desde payload guardado', () => {
      component.savedPayload = {
        type: 'SERVER_HOST_MAINTENANCE',
        esxiHosts: [{ assetId: 1, vmwareCheck: MOCK_RESULT }],
      };
      component.ngOnChanges({ savedPayload: {} as any });
      expect(component.vmwareResults.get(1)).toEqual(MOCK_RESULT);
    });

    it('restaura notes desde payload guardado', () => {
      component.savedPayload = {
        type: 'SERVER_HOST_MAINTENANCE',
        esxiHosts: [],
        notes: 'notas de prueba',
      };
      component.ngOnChanges({ savedPayload: {} as any });
      expect(component.notesControl.value).toBe('notas de prueba');
    });

    it('ignora payload de otro tipo', () => {
      component.savedPayload = { type: 'QNAP_MAINTENANCE', qnap: [] };
      component.ngOnChanges({ savedPayload: {} as any });
      expect(component.vmwareResults.size).toBe(0);
    });

    it('restaura bmcData desde payload guardado', () => {
      const bmcEntry: BmcEntry = { hostId: 1, hostName: 'esxi01', alertStatus: 'alerta', alertCategories: ['psu'] };
      component.savedPayload = {
        type: 'SERVER_HOST_MAINTENANCE',
        esxiHosts: [],
        bmc: [bmcEntry],
      };
      component.ngOnChanges({ savedPayload: {} as any });
      expect(component.bmcData.get(1)?.alertStatus).toBe('alerta');
      expect(component.bmcData.get(1)?.alertCategories).toEqual(['psu']);
    });

    it('no falla si el payload no tiene bmc (compatibilidad con logs anteriores)', () => {
      component.savedPayload = {
        type: 'SERVER_HOST_MAINTENANCE',
        esxiHosts: [{ assetId: 1, vmwareCheck: null }],
      };
      expect(() => component.ngOnChanges({ savedPayload: {} as any })).not.toThrow();
      expect(component.bmcData.size).toBe(0);
    });

    it('restaura controles Windows desde windowsHosts del payload', () => {
      component.infrastructure = makeInfra([makeWinHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
      component.savedPayload = {
        type: 'SERVER_HOST_MAINTENANCE',
        esxiHosts: [],
        windowsHosts: [{ serverId: 2, serverName: 'srv-win01', updates: 'pending', restartScript: 'no_task' }],
      };
      component.ngOnChanges({ savedPayload: {} as any });
      const ctrl = component.windowsControls.get(2)!;
      expect(ctrl.get('updates')!.value).toBe('pending');
      expect(ctrl.get('restartScript')!.value).toBe('no_task');
    });

    it('restaura "No se pudo controlar" con su motivo', () => {
      setInfra(makeWinHost());
      component.savedPayload = {
        type: 'SERVER_HOST_MAINTENANCE',
        esxiHosts: [],
        windowsHosts: [{
          serverId: 2, serverName: 'srv-win01', updates: null, restartScript: null, notChecked: true, notCheckedReason: 'apagado',
        }],
      };
      component.ngOnChanges({ savedPayload: {} as any });
      expect(component.buildPayload().windowsHosts![0].notCheckedReason).toBe('apagado');
      expect(component.windowsCardState(2)).toBe('warn');
    });

    it('no falla si el payload no tiene windowsHosts', () => {
      component.savedPayload = {
        type: 'SERVER_HOST_MAINTENANCE',
        esxiHosts: [],
      };
      expect(() => component.ngOnChanges({ savedPayload: {} as any })).not.toThrow();
    });
  });

  // ── readOnly ───────────────────────────────────────────────────────────────

  describe('ngOnChanges — readOnly', () => {
    it('deshabilita notesControl cuando readOnly es true', () => {
      component.readOnly = true;
      component.ngOnChanges({ readOnly: {} as any });
      expect(component.notesControl.disabled).toBe(true);
    });

    it('deshabilita controles Windows cuando readOnly es true', () => {
      component.infrastructure = makeInfra([makeWinHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
      component.readOnly = true;
      component.ngOnChanges({ readOnly: {} as any });
      const ctrl = component.windowsControls.get(2)!;
      expect(ctrl.get('updates')!.disabled).toBe(true);
      expect(ctrl.get('restartScript')!.disabled).toBe(true);
    });

    it('infrastructure posterior a readOnly: controles deshabilitados', () => {
      component.readOnly = true;
      setInfra(makeWinHost());
      expect(component.windowsControls.get(2)!.disabled).toBeTrue();
    });

    it('habilita controles Windows cuando readOnly vuelve a false', () => {
      component.infrastructure = makeInfra([makeWinHost()]);
      component.ngOnChanges({ infrastructure: {} as any });
      component.readOnly = true;
      component.ngOnChanges({ readOnly: {} as any });
      component.readOnly = false;
      component.ngOnChanges({ readOnly: {} as any });
      const ctrl = component.windowsControls.get(2)!;
      expect(ctrl.get('updates')!.enabled).toBe(true);
    });
  });

  // ── outputs ────────────────────────────────────────────────────────────────

  describe('completar', () => {
    const okBmc = (hostId: number, hostName: string): BmcEntry => ({ hostId, hostName, alertStatus: 'ok' });

    it('sin controlar avisa y no emite', () => {
      setInfra(makeWinHost());
      const spy = spyOn(component.requestComplete, 'emit');
      component.submit();
      expect(toast.warn).toHaveBeenCalledWith('Falta controlar: srv-win01, srv-win01 (BMC)');
      expect(component.submitAttempted).toBeTrue();
      expect(spy).not.toHaveBeenCalled();
    });

    it('completa con todo controlado o con motivo; recorta el del BMC', () => {
      setInfra(makeWinHost());
      component.windowsControls.get(2)!.patchValue({ updates: 'ok', restartScript: 'ok' });
      component.onBmcChange({ hostId: 2, hostName: 'srv-win01', alertStatus: null, notChecked: true, notCheckedReason: 'no tiene ' });
      const spy = spyOn(component.requestComplete, 'emit');
      component.submit();
      expect(spy.calls.mostRecent().args[0]!.bmc![0].notCheckedReason).toBe('no tiene');
    });

    it('motivo solo con espacios no alcanza', () => {
      setInfra(makeWinHost());
      component.onBmcChange(okBmc(2, 'srv-win01'));
      component.windowsControls.get(2)!.patchValue({ notChecked: true, notCheckedReason: '  ' });
      expect(component.missingNames).toEqual(['srv-win01']);
    });

    it('ESXi: el control sin ejecutar no bloquea, el BMC sí', () => {
      expect(component.missingNames).toEqual(['esxi01 (BMC)']);
      component.onBmcChange(okBmc(1, 'esxi01'));
      expect(component.missingNames).toEqual([]);
    });

    it('guardar progreso no se bloquea', () => {
      const spy = spyOn(component.requestSave, 'emit');
      component.save();
      expect(spy).toHaveBeenCalled();
      expect(toast.warn).not.toHaveBeenCalled();
    });

    it('cambiar de tarea limpia submitAttempted', () => {
      component.submit();
      component.task = { ...makeTask(), id: '9' };
      component.ngOnChanges({ task: {} as any });
      expect(component.submitAttempted).toBeFalse();
    });
  });

  describe('outputs', () => {
    it('submit() emite requestComplete con el payload', () => {
      component.onBmcChange({ hostId: 1, hostName: 'esxi01', alertStatus: 'ok' });
      let emitted: ServerHostPayload | undefined;
      component.requestComplete.subscribe(p => (emitted = p));
      component.submit();
      expect(emitted?.type).toBe('SERVER_HOST_MAINTENANCE');
    });

    it('save() emite requestSave con el payload', () => {
      let emitted: ServerHostPayload | undefined;
      component.requestSave.subscribe(p => (emitted = p));
      component.save();
      expect(emitted?.type).toBe('SERVER_HOST_MAINTENANCE');
    });

    it('submitNotDone() emite requestNotDone', () => {
      let emitted = false;
      component.requestNotDone.subscribe(() => (emitted = true));
      component.submitNotDone();
      expect(emitted).toBe(true);
    });
  });

  // ── Ficha InfraDoc ────────────────────────────────────────────────────────

  describe('ficha InfraDoc', () => {
    it('carga la ficha del cliente una sola vez al recibir la tarea', () => {
      component.ngOnChanges({ task: {} as any });
      component.ngOnChanges({ task: {} as any });

      expect(mockInfradoc.getServerDoc).toHaveBeenCalledOnceWith('10');
    });

    it('guarda la ficha por assetId', () => {
      mockInfradoc.getServerDoc.and.returnValue(of([makeDoc()]));
      component.ngOnChanges({ task: {} as any });

      expect(component.serverDocs.get(1)?.name).toBe('esxi01');
    });

    it('si InfraDoc falla marca error y buildPayload omite docCheck', () => {
      mockInfradoc.getServerDoc.and.returnValue(throwError(() => new Error('down')));
      component.ngOnChanges({ task: {} as any });

      expect(component.docLoadError).toBe(true);
      expect(component.buildPayload().docCheck).toBeUndefined();
    });

    it('probar accesos llama probeAccess con el assetId y guarda el resultado', () => {
      const probe$ = new Subject<any[]>();
      mockInfradoc.probeAccess.and.returnValue(probe$);

      component.onProbe(1);
      expect(component.probingHosts.has(1)).toBe(true);

      probe$.next([{ kind: 'bmc', port: 694, reachable: true, ms: 80 }]);
      probe$.complete();

      expect(mockInfradoc.probeAccess).toHaveBeenCalledWith(1);
      expect(component.probingHosts.has(1)).toBe(false);
      expect(component.docProbes.get(1)?.length).toBe(1);
    });

    it('esxiVmNames sale del control VMware del host', () => {
      expect(component.esxiVmNames(1)).toBeNull();
      component.vmwareResults.set(1, { ...MOCK_RESULT, vms: { ...MOCK_RESULT.vms, names: ['SQL02', 'NUEVA'] } });
      expect(component.esxiVmNames(1)).toEqual(['SQL02', 'NUEVA']);
    });

    it('buildPayload incluye docCheck con faltantes y VMs sin documentar', () => {
      mockInfradoc.getServerDoc.and.returnValue(of([makeDoc()]));
      component.ngOnChanges({ task: {} as any });
      component.vmwareResults.set(1, { ...MOCK_RESULT, vms: { ...MOCK_RESULT.vms, names: ['SQL02', 'NUEVA'] } });

      const [entry] = component.buildPayload().docCheck!;

      expect(entry.hostId).toBe(1);
      expect(entry.hostName).toBe('esxi01');
      expect(entry.missing).toEqual(['cpu', 'vm:NUEVA']);
      expect(entry.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it('en solo lectura no carga InfraDoc y restaura docCheck guardado', () => {
      component.readOnly = true;
      component.savedPayload = {
        type: 'SERVER_HOST_MAINTENANCE', esxiHosts: [],
        docCheck: [{ hostId: 1, hostName: 'esxi01', missing: ['cpu'], warnings: [], checkedAt: 'x' }],
      };
      component.ngOnChanges({ task: {} as any, readOnly: {} as any, savedPayload: {} as any });

      expect(mockInfradoc.getServerDoc).not.toHaveBeenCalled();
      expect(component.savedDocCheck.get(1)?.missing).toEqual(['cpu']);
    });
  });

  describe('showDocCard', () => {
    it('muestra la card mientras carga la ficha', () => {
      mockInfradoc.getServerDoc.and.returnValue(new Subject<ServerDoc[]>());
      component.ngOnChanges({ task: {} as any });
      expect(component.showDocCard(1)).toBe(true);
    });

    it('oculta la card si la ficha cargó y el host no tiene datos (ej. cliente interno)', () => {
      mockInfradoc.getServerDoc.and.returnValue(of([]));
      component.ngOnChanges({ task: {} as any });
      expect(component.showDocCard(1)).toBe(false);
    });

    it('muestra la card con error de carga', () => {
      mockInfradoc.getServerDoc.and.returnValue(throwError(() => new Error('down')));
      component.ngOnChanges({ task: {} as any });
      expect(component.showDocCard(1)).toBe(true);
    });

    it('solo lectura: solo si hay docCheck guardado para el host', () => {
      component.readOnly = true;
      expect(component.showDocCard(1)).toBe(false);
      component.savedDocCheck.set(1, { hostId: 1, hostName: 'esxi01', missing: [], warnings: [], checkedAt: 'x' });
      expect(component.showDocCard(1)).toBe(true);
    });
  });

  describe('avisar y releer la ficha', () => {
    const loaded = (): jasmine.Spy => {
      const spy = jasmine.createSpy('docLoaded');
      component.docLoaded.subscribe(spy);
      return spy;
    };

    it('avisa una sola vez lo que faltaba al cargar la ficha', () => {
      const spy = loaded();
      mockInfradoc.getServerDoc.and.returnValue(of([makeDoc()]));
      component.ngOnChanges({ task: {} as any });
      component.ngOnChanges({ readOnly: {} as any });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.calls.mostRecent().args[0][0].missing).toEqual(['cpu']);
    });

    it('avisa de nuevo cuando el control ESXi detecta VMs sin documentar', () => {
      const spy = loaded();
      mockInfradoc.getServerDoc.and.returnValue(of([makeDoc({ missing: [] })]));
      component.ngOnChanges({ task: {} as any });
      expect(spy.calls.mostRecent().args[0][0].missing).toEqual([]);

      mockVmwareApi.healthCheck.and.returnValue(of({ ...MOCK_RESULT, vms: { ...MOCK_RESULT.vms, names: ['SQL02', 'NUEVA'] } }));
      component.onRunCheck(1);
      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy.calls.mostRecent().args[0][0].missing).toEqual(['vm:NUEVA']);
    });

    it('el control ESXi no avisa sin ficha ni si ya se cambió de tarea', () => {
      const spy = loaded();
      mockVmwareApi.healthCheck.and.returnValue(of(MOCK_RESULT));
      component.onRunCheck(1);
      expect(spy).not.toHaveBeenCalled();

      mockInfradoc.getServerDoc.and.returnValue(of([makeDoc()]));
      component.ngOnChanges({ task: {} as any });
      const check = new Subject<VmwareHealthResult>();
      mockVmwareApi.healthCheck.and.returnValue(check);
      component.onRunCheck(1);
      component.task = { ...makeTask(), id: 'otra' };
      spy.calls.reset();
      check.next(MOCK_RESULT);
      expect(spy).not.toHaveBeenCalled();
    });

    it('no avisa en solo lectura, con error ni sin fichas', () => {
      const spy = loaded();
      component.ngOnChanges({ task: {} as any });
      component.task = { ...makeTask(), id: 'otra' };
      mockInfradoc.getServerDoc.and.returnValue(throwError(() => new Error('down')));
      component.ngOnChanges({ task: {} as any });
      component.task = { ...makeTask(), id: 'tercera' };
      component.readOnly = true;
      component.ngOnChanges({ task: {} as any, readOnly: {} as any });
      expect(spy).not.toHaveBeenCalled();
    });

    it('al releer trae lo nuevo sin tocar lo cargado', () => {
      mockInfradoc.getServerDoc.and.returnValue(of([makeDoc()]));
      component.ngOnChanges({ task: {} as any });
      component.notesControl.setValue('nota');
      component.onBmcChange({ hostId: 1, hostName: 'esxi01', alertStatus: 'ok' });
      component.vmwareResults.set(1, { ...MOCK_RESULT, vms: { ...MOCK_RESULT.vms, names: ['SQL02', 'NUEVA'] } });

      mockInfradoc.getServerDoc.and.returnValue(of([makeDoc({ missing: [], linkedVms: ['SQL02'] })]));
      let result: any;
      component.refreshDocCheck().subscribe(r => { result = r; });

      expect(result[0].missing).toEqual(['vm:NUEVA']);
      expect(component.serverDocs.get(1)?.missing).toEqual([]);
      expect(component.notesControl.value).toBe('nota');
      expect(component.bmcData.get(1)?.alertStatus).toBe('ok');
    });

    it('si no se puede releer devuelve null y conserva la primera lectura', () => {
      mockInfradoc.getServerDoc.and.returnValue(of([makeDoc()]));
      component.ngOnChanges({ task: {} as any });
      mockInfradoc.getServerDoc.and.returnValue(throwError(() => new Error('down')));
      let result: unknown = 'sin emitir';
      component.refreshDocCheck().subscribe(r => { result = r; });
      expect(result).toBeNull();
      expect(component.docLoadError).toBe(false);
      expect(component.buildPayload().docCheck?.[0].missing).toEqual(['cpu']);
    });

    it('si la primera lectura falló, la relectura la recupera', () => {
      mockInfradoc.getServerDoc.and.returnValue(throwError(() => new Error('down')));
      component.ngOnChanges({ task: {} as any });
      mockInfradoc.getServerDoc.and.returnValue(of([makeDoc()]));
      let result: any;
      component.refreshDocCheck().subscribe(r => { result = r; });
      expect(result[0].missing).toEqual(['cpu']);
      expect(component.docLoadError).toBe(false);
    });
  });
});
