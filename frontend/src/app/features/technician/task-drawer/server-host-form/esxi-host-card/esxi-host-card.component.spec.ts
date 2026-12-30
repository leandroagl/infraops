import { EsxiHostCardComponent } from './esxi-host-card.component';
import { InfraAsset } from '../../../../../core/models/infradoc.models';
import { VmwareHealthResult } from '../../../../../core/models/maintenance-log.models';

const makeHost = (uri1: string | null = null, uri2: string | null = null): InfraAsset => ({
  assetId: 1, name: 'esxi01', ip: '192.168.1.10',
  bmcIp: null, bmcType: null, os: null, make: null, model: null, uri1, uri2,
});

const MOCK_RESULT: VmwareHealthResult = {
  host: {
    name: 'esxi01', esxiVersion: 'VMware ESXi 7.0.3 build-21930508',
    uptimeHours: 120, cpuUsagePct: 25, memUsagePct: 60,
    overallStatus: 'green', hardwareAlerts: [],
  },
  datastores: [{ name: 'datastore1', type: 'VMFS', capacityGb: 500, freeGb: 200, usedPct: 60, accessible: true }],
  vms: { poweredOn: 3, poweredOff: 1, suspended: 0, snapshotTotal: 0, snapshots: [], toolsNotOk: 0 },
  network: { vswitchErrors: [], nicsFailed: [], nicsOnline: [] },
  collectedAt: '2026-06-29T10:00:00.000Z',
};

describe('EsxiHostCardComponent', () => {
  let component: EsxiHostCardComponent;

  beforeEach(() => {
    component = new EsxiHostCardComponent();
    component.host = makeHost();
  });

  describe('vmwareUri', () => {
    it('retorna null cuando el host no tiene URIs con puerto VMware', () => {
      expect(component.vmwareUri).toBeNull();
    });

    it('retorna la URI cuando uri1 tiene puerto en rango 344-348', () => {
      component.host = makeHost('esxi.cliente.com:344', null);
      expect(component.vmwareUri).toBe('esxi.cliente.com:344');
    });

    it('retorna uri2 cuando solo uri2 tiene puerto VMware', () => {
      component.host = makeHost('app.cliente.com:443', 'esxi.cliente.com:346');
      expect(component.vmwareUri).toBe('esxi.cliente.com:346');
    });
  });

  describe('canRun', () => {
    it('es false cuando no hay URI VMware', () => {
      expect(component.canRun).toBe(false);
    });

    it('es false cuando loading es true aunque haya URI VMware', () => {
      component.host = makeHost('esxi.cliente.com:344', null);
      component.loading = true;
      expect(component.canRun).toBe(false);
    });

    it('es false cuando readOnly es true', () => {
      component.host = makeHost('esxi.cliente.com:344', null);
      component.readOnly = true;
      expect(component.canRun).toBe(false);
    });

    it('es true cuando hay URI VMware, loading false, readOnly false', () => {
      component.host = makeHost('esxi.cliente.com:344', null);
      expect(component.canRun).toBe(true);
    });
  });

  describe('onRunClick', () => {
    it('emite runCheck cuando hay URI VMware (el padre manda el assetId, no la URL)', () => {
      component.host = makeHost('esxi.cliente.com:344', null);
      let emitted = false;
      component.runCheck.subscribe(() => (emitted = true));
      component.onRunClick();
      expect(emitted).toBe(true);
    });

    it('no emite cuando no hay URI VMware', () => {
      let emitted = false;
      component.runCheck.subscribe(() => (emitted = true));
      component.onRunClick();
      expect(emitted).toBe(false);
    });
  });

  describe('cardState', () => {
    const withResult = (patch: (r: VmwareHealthResult) => void): VmwareHealthResult => {
      const r: VmwareHealthResult = JSON.parse(JSON.stringify(MOCK_RESULT));
      patch(r);
      return r;
    };

    it('info sin control ejecutado', () => {
      expect(component.cardState).toBe('info');
    });

    it('err cuando el control falló', () => {
      component.error = 'timeout';
      expect(component.cardState).toBe('err');
    });

    it('ok con todo en parámetros', () => {
      component.result = MOCK_RESULT;
      expect(component.cardState).toBe('ok');
    });

    it('crit con HW red, alertas, datastore crítico/inaccesible o errores de vSwitch', () => {
      component.result = withResult(r => r.host.overallStatus = 'red');
      expect(component.cardState).toBe('crit');
      component.result = withResult(r => r.host.hardwareAlerts = ['PSU']);
      expect(component.cardState).toBe('crit');
      component.result = withResult(r => r.datastores[0].usedPct = 90);
      expect(component.cardState).toBe('crit');
      component.result = withResult(r => r.datastores[0].accessible = false);
      expect(component.cardState).toBe('crit');
      component.result = withResult(r => r.network.vswitchErrors = ['vSwitch0']);
      expect(component.cardState).toBe('crit');
    });

    it('warn con HW yellow, datastore > 70, NIC sin link o snapshots viejos', () => {
      component.result = withResult(r => r.host.overallStatus = 'yellow');
      expect(component.cardState).toBe('warn');
      component.result = withResult(r => r.datastores[0].usedPct = 75);
      expect(component.cardState).toBe('warn');
      component.result = withResult(r => r.network.nicsFailed = ['vmnic1']);
      expect(component.cardState).toBe('warn');
      component.result = withResult(r => r.vms.snapshots = [{ vmName: 'vm1', count: 1, oldestDays: 40 }]);
      expect(component.cardState).toBe('warn');
    });
  });

  describe('statusBadgeClass', () => {
    it('retorna badge--crit para overallStatus red', () => {
      expect(component.statusBadgeClass('red')).toBe('badge--crit');
    });
    it('retorna badge--warn para overallStatus yellow', () => {
      expect(component.statusBadgeClass('yellow')).toBe('badge--warn');
    });
    it('retorna badge--ok para overallStatus green', () => {
      expect(component.statusBadgeClass('green')).toBe('badge--ok');
    });
  });

  describe('datastoreClass', () => {
    it('retorna metric--crit cuando el datastore no es accesible', () => {
      expect(component.datastoreClass(50, false)).toBe('metric--crit');
    });
    it('retorna metric--crit cuando usedPct > 85', () => {
      expect(component.datastoreClass(86, true)).toBe('metric--crit');
    });
    it('retorna metric--warn cuando usedPct > 70', () => {
      expect(component.datastoreClass(75, true)).toBe('metric--warn');
    });
    it('retorna metric--ok para uso normal accesible', () => {
      expect(component.datastoreClass(60, true)).toBe('metric--ok');
    });
  });

  describe('snapshotClass', () => {
    it('retorna badge--crit para snapshots con más de 90 días', () => {
      expect(component.snapshotClass(91)).toBe('badge--crit');
    });
    it('retorna badge--warn para snapshots entre 31 y 90 días', () => {
      expect(component.snapshotClass(45)).toBe('badge--warn');
    });
    it('retorna badge--ok para snapshots de 30 días o menos', () => {
      expect(component.snapshotClass(30)).toBe('badge--ok');
    });
  });
});
