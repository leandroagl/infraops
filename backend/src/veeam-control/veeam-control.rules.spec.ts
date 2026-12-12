import { buildControl, jobState, normalizeVmName, vmState } from './veeam-control.rules';
import { ControlVm } from './veeam-control.types';
import { VeeamJobCoverage } from '../integrations/veeam/veeam-coverage';

const now = new Date('2026-12-28T12:00:00-03:00');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();

const backupJob = (name: string, vms: [string, number, string | null][], over: Partial<VeeamJobCoverage> = {}): VeeamJobCoverage => ({
  id: name, name, kind: 'backup', disabled: false, retention: { type: 'Days', quantity: 7 },
  vms: vms.map(([n, f, l]) => ({ name: n, fullsInMonth: f, lastPointAt: l })),
  ...over,
});

const base = { infradocVms: [] as string[], vmwareVms: null as string[] | null, previous: [], replicaLastRun: new Map<string, string | null>(), now };

describe('normalizeVmName', () => {
  it('recorta espacios y pasa a mayúsculas', () => expect(normalizeVmName('  neo_db ')).toBe('NEO_DB'));
});

describe('vmState', () => {
  it('2 fulls y punto reciente → ok', () => expect(vmState(2, hoursAgo(9), now)).toEqual({ state: 'ok', hint: null }));
  it('1 full → warn verificar cadena', () => expect(vmState(1, hoursAgo(9), now)).toEqual({ state: 'warn', hint: 'verificar cadena' }));
  it('0 fulls → crit sin full en el mes', () => expect(vmState(0, hoursAgo(9), now)).toEqual({ state: 'crit', hint: 'sin full en el mes' }));
  it('último punto de más de 36 h → crit', () => expect(vmState(4, hoursAgo(37), now)).toEqual({ state: 'crit', hint: 'último punto hace 1 día' }));
  it('último punto de 3 días → plural', () => expect(vmState(4, hoursAgo(75), now).hint).toBe('último punto hace 3 días'));
  it('sin puntos → crit', () => expect(vmState(4, null, now)).toEqual({ state: 'crit', hint: 'sin puntos' }));
  it('fulls no disponibles (null) y punto reciente → ok, sin juzgar fulls', () =>
    expect(vmState(null, hoursAgo(9), now)).toEqual({ state: 'ok', hint: null }));
  it('fulls no disponibles y punto viejo → crit por el punto', () =>
    expect(vmState(null, hoursAgo(37), now).state).toBe('crit'));
});

describe('jobState', () => {
  const vm = (state: ControlVm['state']): ControlVm =>
    ({ vmName: 'x', fullsInMonth: 2, lastPointAt: null, inInfradoc: true, inVmware: null, state, hint: null });
  it('deshabilitado → off', () => expect(jobState({ disabled: true, vms: [vm('crit')] })).toBe('off'));
  it('peor de sus VMs', () => expect(jobState({ disabled: false, vms: [vm('ok'), vm('crit'), vm('warn')] })).toBe('crit'));
  it('sin VMs y habilitado → crit', () => expect(jobState({ disabled: false, vms: [] })).toBe('crit'));
});

describe('buildControl', () => {
  it('arma VMs del job con estado, presencia en InfraDoc y estado del job', () => {
    const res = buildControl({ ...base, coverage: [backupJob('03 SQL', [['SQL', 1, hoursAgo(8)]])], infradocVms: ['SQL'] });
    expect(res.jobs[0]).toMatchObject({
      name: '03 SQL', kind: 'backup', state: 'warn', lastPointAt: hoursAgo(8),
      vms: [{ vmName: 'SQL', fullsInMonth: 1, inInfradoc: true, inVmware: null, state: 'warn', hint: 'verificar cadena' }],
    });
  });

  it('job multi-VM: lastPointAt del job = el punto más viejo de sus VMs', () => {
    const res = buildControl({ ...base, coverage: [backupJob('NEO', [['A', 2, hoursAgo(7)], ['B', 2, hoursAgo(72)]])] });
    expect(res.jobs[0].lastPointAt).toBe(hoursAgo(72));
    expect(res.jobs[0].state).toBe('crit');
  });

  it('réplica: sin fulls, último punto = última corrida, crit solo si >36 h', () => {
    const replica = backupJob('Replicas', [['DC', 0, null]], { kind: 'replica', retention: null });
    const ok = buildControl({ ...base, coverage: [replica], replicaLastRun: new Map([['Replicas', hoursAgo(1)]]) });
    expect(ok.jobs[0]).toMatchObject({ kind: 'replica', state: 'ok', lastPointAt: hoursAgo(1) });
    expect(ok.jobs[0].vms[0]).toMatchObject({ fullsInMonth: null, lastPointAt: hoursAgo(1), state: 'ok' });
    const stale = buildControl({ ...base, coverage: [replica], replicaLastRun: new Map([['Replicas', hoursAgo(40)]]) });
    expect(stale.jobs[0].state).toBe('crit');
  });

  it('VM de InfraDoc fuera de jobs de backup → outsideVms con el arrastre', () => {
    const res = buildControl({
      ...base, coverage: [backupJob('01 DC', [['DC', 4, hoursAgo(9)]])], infradocVms: ['DC', 'TS01', 'TEST-W11'],
      previous: [
        { vmName: 'ts01', coverage: 'agent', excludedReason: null },
        { vmName: 'TEST-W11', coverage: 'excluded', excludedReason: 'lab de pruebas' },
      ],
    });
    expect(res.outsideVms).toEqual([
      { vmName: 'TS01', inInfradoc: true, inVmware: null, previousCoverage: 'agent', previousExcludedReason: null },
      { vmName: 'TEST-W11', inInfradoc: true, inVmware: null, previousCoverage: 'excluded', previousExcludedReason: 'lab de pruebas' },
    ]);
  });

  it('VM de un job deshabilitado queda en su job con estado off, no fuera de jobs', () => {
    const res = buildControl({ ...base, coverage: [backupJob('QA', [['QA', 0, hoursAgo(900)]], { disabled: true })], infradocVms: ['QA'] });
    expect(res.outsideVms).toEqual([]);
    expect(res.jobs[0].state).toBe('off');
    expect(res.jobs[0].vms[0].state).toBe('off');
  });

  it('empareja nombres con distinta mayúscula entre fuentes', () => {
    const res = buildControl({ ...base, coverage: [backupJob('NEO', [['NEO_DB', 2, hoursAgo(7)]])], infradocVms: ['neo_db'], vmwareVms: ['Neo_DB'] });
    expect(res.outsideVms).toEqual([]);
    expect(res.docMissing).toEqual([]);
    expect(res.jobs[0].vms[0]).toMatchObject({ inInfradoc: true, inVmware: true });
  });

  it('sin datos de VMware: vmwareAvailable false, inVmware null y sin faltantes de VMware', () => {
    const res = buildControl({ ...base, coverage: [], infradocVms: ['FS-2019'] });
    expect(res.vmwareAvailable).toBe(false);
    expect(res.outsideVms[0].inVmware).toBeNull();
    expect(res.docMissing).toEqual([]);
  });

  it('faltantes de doc (spec): en Veeam sin InfraDoc · en InfraDoc sin Veeam ni VMware', () => {
    const res = buildControl({
      ...base,
      coverage: [backupJob('NEO', [['Neoretail', 2, hoursAgo(7)], ['NEO_DB', 2, hoursAgo(7)], ['HV-FS', 2, hoursAgo(7)]])],
      infradocVms: ['NEO_DB', 'FS-2019', 'HV-FS'],
      vmwareVms: ['NEO_DB', 'Neoretail', 'APP-NEW'],
    });
    expect(res.vmwareAvailable).toBe(true);
    // HV-FS (Hyper-V/físico en Veeam) no es "¿baja o renombre?"; APP-NEW (solo VMware) no cuenta como doc.
    expect(res.docMissing).toEqual(['vm-not-in-infradoc:Neoretail', 'vm-not-in-vmware:FS-2019']);
  });

  it('lista base fuera de jobs = InfraDoc: una VM solo de VMware (réplica, vCLS) no aparece', () => {
    const res = buildControl({
      ...base,
      coverage: [backupJob('NEO', [['NEO_DB', 2, hoursAgo(7)]])],
      infradocVms: ['NEO_DB', 'FS-2019'],
      vmwareVms: ['NEO_DB', 'FS01_replica', 'vCLS-1'],
    });
    expect(res.outsideVms).toEqual([
      { vmName: 'FS-2019', inInfradoc: true, inVmware: false, previousCoverage: null, previousExcludedReason: null },
    ]);
  });
});
