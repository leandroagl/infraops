import { buildControl, classifyVeeamError, jobState, normalizeVmName, restoreCycle, vmState } from './veeam-control.rules';
import { ControlVm } from './veeam-control.types';
import { VeeamJobCoverage } from '../integrations/veeam/veeam-coverage';

const now = new Date('2026-12-28T12:00:00-03:00');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();

const backupJob = (name: string, vms: [string, number, string | null][], over: Partial<VeeamJobCoverage> = {}): VeeamJobCoverage => ({
  id: name, name, kind: 'backup', disabled: false, retention: { type: 'Days', quantity: 7 },
  vms: vms.map(([n, f, l]) => ({ name: n, fullsInMonth: f, lastPointAt: l })),
  ...over,
});

const agentJob = (name: string, ip: string, fqdn: string | null, fulls: number, last: string | null): VeeamJobCoverage => ({
  id: name, name, kind: 'agent', disabled: false, retention: null, agentHost: { fqdn, ip },
  vms: [{ name: ip, fullsInMonth: fulls, lastPointAt: last }],
});

const base = { infradocAssets: [] as { name: string; ip: string | null }[], infradocVms: [] as string[], vmwareVms: null as string[] | null, previous: [], replicaLastRun: new Map<string, string | null>(), now };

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

  it('con un servidor caído, la VM que el mes pasado estaba en un job arrastra "job"; si no, no', () => {
    const prev = [{ vmName: 'SQL01', coverage: 'job' as const, excludedReason: null }];
    const input = { ...base, coverage: [backupJob('01 DC', [['DC', 4, hoursAgo(9)]])], infradocVms: ['DC', 'SQL01'], previous: prev };
    expect(buildControl({ ...input, serverDown: true }).outsideVms[0].previousCoverage).toBe('job');
    expect(buildControl(input).outsideVms[0].previousCoverage).toBeNull();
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

describe('buildControl · agents', () => {
  it('se cruza con InfraDoc por IP: vmName de InfraDoc, host visible y sale de fuera de jobs', () => {
    const res = buildControl({
      ...base, coverage: [agentJob('FS_Disco_E', '192.168.16.238', 'FS.atalaya.local', 2, hoursAgo(11))],
      infradocVms: ['FS'], infradocAssets: [{ name: 'FS', ip: '192.168.16.238' }], vmwareVms: ['FS'],
    });
    expect(res.jobs[0]).toMatchObject({
      name: 'FS_Disco_E', kind: 'agent', host: 'FS.atalaya.local · 192.168.16.238', state: 'ok',
      vms: [{ vmName: 'FS', fullsInMonth: 2, inInfradoc: true, inVmware: null, state: 'ok' }],
    });
    expect(res.outsideVms).toEqual([]);
  });

  it('si la IP no coincide, cruza por el nombre corto del host', () => {
    const res = buildControl({
      ...base, coverage: [agentJob('Datos', '10.0.0.9', 'fs.acme.local', 2, hoursAgo(5))],
      infradocVms: ['FS'], infradocAssets: [{ name: 'FS', ip: '10.0.0.50' }],
    });
    expect(res.jobs[0].vms[0]).toMatchObject({ vmName: 'FS', inInfradoc: true });
  });

  it('sin coincidencia: vmName = host corto, inInfradoc false, no suma a doc; punto viejo → crit', () => {
    const res = buildControl({ ...base, coverage: [agentJob('SAS_E', '192.168.2.59', null, 0, hoursAgo(24 * 85))] });
    expect(res.jobs[0]).toMatchObject({ host: '192.168.2.59', state: 'crit', vms: [{ vmName: '192.168.2.59', inInfradoc: false }] });
    expect(res.docMissing).toEqual([]);
  });
});

describe('restoreCycle', () => {
  const t = (cycle: number, vmName: string, result: 'ok' | 'warning' | 'error', completesCycle = false) =>
    ({ done: true as const, cycle, vmName, type: 'files' as const, what: null, pointDate: null, durationMin: null, result, note: null, completesCycle });

  it('sin historial → ciclo 1, nada probado', () => {
    expect(restoreCycle([])).toEqual({ cycle: 1, tested: [], last: null });
  });

  it('suma las VMs probadas OK del ciclo actual (más reciente primero)', () => {
    const res = restoreCycle([
      { at: '2026-11-05', test: t(1, 'FS', 'ok') },
      { at: '2026-10-05', test: { done: false, cycle: 1 } },
      { at: '2026-09-05', test: t(1, 'TS', 'error') },
      { at: '2026-08-05', test: t(1, 'DC', 'ok') },
      { at: '2026-07-05', test: undefined },
    ]);
    expect(res.cycle).toBe(1);
    expect(res.tested).toEqual([{ vmName: 'FS', at: '2026-11-05' }, { vmName: 'DC', at: '2026-08-05' }]);
    expect(res.last).toEqual({ vmName: 'FS', at: '2026-11-05', result: 'ok', type: 'files' });
  });

  it('si la última prueba completó el ciclo, arranca el siguiente vacío', () => {
    const res = restoreCycle([{ at: '2026-11-05', test: t(1, 'FS', 'ok', true) }, { at: '2026-10-05', test: t(1, 'DC', 'ok') }]);
    expect(res.cycle).toBe(2);
    expect(res.tested).toEqual([]);
    expect(res.last?.vmName).toBe('FS');
  });
});

describe('classifyVeeamError', () => {
  const axiosErr = (code: string, message = code) => Object.assign(new Error(message), { code });

  it('nombre que no resuelve → dns', () => {
    expect(classifyVeeamError(axiosErr('ENOTFOUND', 'getaddrinfo ENOTFOUND acme.ondravirtual.com.ar'))).toBe('dns');
    expect(classifyVeeamError(axiosErr('EAI_AGAIN'))).toBe('dns');
  });
  it('sin respuesta → timeout', () => {
    expect(classifyVeeamError(axiosErr('ETIMEDOUT'))).toBe('timeout');
    expect(classifyVeeamError(axiosErr('ECONNABORTED', 'timeout of 15000ms exceeded'))).toBe('timeout');
    expect(classifyVeeamError(new Error('timeout of 30000ms exceeded'))).toBe('timeout');
    expect(classifyVeeamError(axiosErr('EHOSTUNREACH'))).toBe('timeout');
  });
  it('llega pero nadie escucha o corta → refused', () => {
    expect(classifyVeeamError(axiosErr('ECONNREFUSED'))).toBe('refused');
    expect(classifyVeeamError(axiosErr('ECONNRESET'))).toBe('refused');
  });
  it('401/403 o token rechazado → auth', () => {
    expect(classifyVeeamError({ message: 'Request failed with status code 401', response: { status: 401 } })).toBe('auth');
    expect(classifyVeeamError({ message: 'x', response: { status: 403 } })).toBe('auth');
    expect(classifyVeeamError(new Error('Authentication failed'))).toBe('auth');
  });
  it('ninguna versión de API aceptada → version', () => {
    expect(classifyVeeamError(new Error('No se encontró versión de API compatible con este servidor Veeam'))).toBe('version');
  });
  it('cualquier otra cosa → other', () => {
    expect(classifyVeeamError(new Error('boom'))).toBe('other');
    expect(classifyVeeamError('raro')).toBe('other');
  });
});
