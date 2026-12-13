import { BadRequestException } from '@nestjs/common';
import { VeeamControlService } from './veeam-control.service';
import { TaskType } from '../tasks/task-type.enum';

describe('VeeamControlService', () => {
  const task = { id: 't1', clientId: 'c1', type: TaskType.VEEAM_BACKUP, scheduledDate: '2026-12-01' };
  let taskRepo: { findOne: jest.Mock };
  let logRepo: { findOne: jest.Mock; find: jest.Mock };
  let configRepo: { find: jest.Mock };
  let veeam: { getCoverage: jest.Mock; getJobStatuses: jest.Mock };
  let integrationConfig: { getVeeamConfigDecrypted: jest.Mock };
  let infrastructure: { getClientInfrastructure: jest.Mock };
  let vmware: { runHealthCheck: jest.Mock };
  let svc: VeeamControlService;

  const coverage = {
    version: '12.3',
    jobs: [{ id: 'j1', name: '01 DC', kind: 'backup', disabled: false, retention: { type: 'Days', quantity: 4 },
      vms: [{ name: 'DC', fullsInMonth: 4, lastPointAt: new Date().toISOString() }] }],
  };

  const esxiHosts = [
    { assetId: 1, name: 'esxi01', uri1: null, uri2: null },
    { assetId: 2, name: 'esxi02', uri1: null, uri2: null },
  ];
  const serverLog = { registeredAt: '2026-12-03T10:00:00.000Z', payload: { type: 'SERVER_HOST_MAINTENANCE', esxiHosts: [
    { assetId: 1, vmwareCheck: { vms: { names: ['DC', 'TS01'] } } },
    { assetId: 2, vmwareCheck: { vms: { names: ['APP-NEW'] } } },
  ] } };
  const veeamLog = { payload: { type: 'VEEAM_BACKUP', notes: null, vms: [
    { vmName: 'DC', coverage: 'job', fullsInMonth: 4 },
    { vmName: 'TS01', coverage: 'agent', fullsInMonth: 2 },
  ] } };

  function logsBy(type: TaskType, value: unknown) {
    logRepo.findOne.mockImplementation((opts: { where: { task: { type: TaskType } } }) =>
      Promise.resolve(opts.where.task.type === type ? value : null));
  }

  beforeEach(() => {
    taskRepo = { findOne: jest.fn().mockResolvedValue(task) };
    logRepo = { findOne: jest.fn().mockImplementation((opts: { where: { task: { type: TaskType } } }) =>
      Promise.resolve(opts.where.task.type === TaskType.SERVER_HOST_MAINTENANCE ? serverLog : veeamLog)),
      find: jest.fn().mockResolvedValue([]) };
    configRepo = { find: jest.fn().mockResolvedValue([{ id: 'v1', host: '192.168.1.15', port: 9419, isEnabled: true }]) };
    veeam = {
      getCoverage: jest.fn().mockResolvedValue(coverage),
      getJobStatuses: jest.fn().mockResolvedValue([]),
    };
    integrationConfig = { getVeeamConfigDecrypted: jest.fn().mockResolvedValue({ username: 'u', password: 'p' }) };
    infrastructure = { getClientInfrastructure: jest.fn().mockResolvedValue({
      esxiHosts, windowsVMs: [{ name: 'TS01' }], domainControllers: [{ name: 'DC' }], linuxVMs: [],
    }) };
    vmware = { runHealthCheck: jest.fn() };
    svc = new VeeamControlService(
      taskRepo as never, logRepo as never, configRepo as never, veeam as never,
      integrationConfig as never, infrastructure as never, vmware as never,
    );
  });

  it('arma el control con Veeam OK', async () => {
    const dto = await svc.getForTask('t1');
    expect(dto.servers).toEqual([{ key: 'VEEAM:v1', host: '192.168.1.15', port: 9419, version: '12.3', reachable: true, error: null, errorKind: null }]);
    expect(dto.jobs[0].serverKey).toBe('VEEAM:v1');
    expect(dto.jobs.map((j) => j.name)).toEqual(['01 DC']);
    expect(dto.outsideVms.map((v) => v.vmName)).toEqual(['TS01']);
    expect(dto.docMissing).toEqual([]);
  });

  describe('varios servidores Veeam', () => {
    const cov2 = {
      version: '12.1',
      jobs: [
        { id: 'k1', name: '05 SQL', kind: 'backup', disabled: false, retention: null,
          vms: [{ name: 'TS01', fullsInMonth: 2, lastPointAt: new Date().toISOString() }] },
        { id: 'k2', name: 'Replicas', kind: 'replica', disabled: false, retention: null, vms: [{ name: 'TS01', fullsInMonth: null, lastPointAt: null }] },
      ],
    };
    beforeEach(() => configRepo.find.mockResolvedValue([
      { id: 'v1', host: 'h', port: 9419, isEnabled: true },
      { id: 'v2', host: 'h', port: 9420, isEnabled: true },
    ]));

    it('lee cada servidor y junta sus jobs, cada uno con su servidor', async () => {
      veeam.getCoverage.mockImplementation((_h: string, port: number) => Promise.resolve(port === 9419 ? coverage : cov2));
      veeam.getJobStatuses.mockImplementation((_h: string, port: number) =>
        Promise.resolve(port === 9420 ? [{ jobName: 'Replicas', lastRunAt: '2026-12-10T05:00:00.000Z' }] : []));
      const dto = await svc.getForTask('t1');
      expect(dto.servers.map((s) => [s.key, s.version, s.reachable])).toEqual([['VEEAM:v1', '12.3', true], ['VEEAM:v2', '12.1', true]]);
      expect(dto.jobs.map((j) => [j.name, j.serverKey])).toEqual([['01 DC', 'VEEAM:v1'], ['05 SQL', 'VEEAM:v2'], ['Replicas', 'VEEAM:v2']]);
      expect(dto.jobs.find((j) => j.name === 'Replicas')?.lastPointAt).toBe('2026-12-10T05:00:00.000Z');
      expect(dto.outsideVms).toEqual([]);
    });

    it('si uno no responde: los jobs del otro igual, y sus VMs quedan fuera de jobs', async () => {
      veeam.getCoverage.mockImplementation((_h: string, port: number) =>
        port === 9419 ? Promise.resolve(coverage) : Promise.reject(Object.assign(new Error('getaddrinfo ENOTFOUND h'), { code: 'ENOTFOUND' })));
      const dto = await svc.getForTask('t1');
      expect(dto.servers[1]).toMatchObject({ key: 'VEEAM:v2', reachable: false, errorKind: 'dns' });
      expect(dto.jobs.map((j) => j.name)).toEqual(['01 DC']);
      expect(dto.outsideVms.map((v) => v.vmName)).toEqual(['TS01']);
    });

    it('uno apagado en Admin: no se conecta y figura deshabilitado', async () => {
      configRepo.find.mockResolvedValue([
        { id: 'v1', host: 'h', port: 9419, isEnabled: true },
        { id: 'v2', host: 'h', port: 9420, isEnabled: false },
      ]);
      const dto = await svc.getForTask('t1');
      expect(veeam.getCoverage).toHaveBeenCalledTimes(1);
      expect(dto.servers[1]).toMatchObject({ key: 'VEEAM:v2', reachable: false, errorKind: 'disabled' });
    });
  });

  it('mes evaluado = día 1 del mes de scheduledDate', async () => {
    taskRepo.findOne.mockResolvedValue({ ...task, scheduledDate: '2026-11-15' });
    await svc.getForTask('t1');
    const monthStart: Date = veeam.getCoverage.mock.calls[0][4];
    expect([monthStart.getFullYear(), monthStart.getMonth(), monthStart.getDate(), monthStart.getHours()]).toEqual([2026, 10, 1, 0]);
  });

  it('Veeam con timeout → reachable false, error, sin jobs y VMs de InfraDoc fuera de jobs con arrastre', async () => {
    veeam.getCoverage.mockRejectedValue(new Error('timeout of 30000ms exceeded'));
    const dto = await svc.getForTask('t1');
    expect(dto.servers[0]).toMatchObject({ reachable: false, error: 'timeout of 30000ms exceeded', errorKind: 'timeout', version: null });
    expect(dto.jobs).toEqual([]);
    expect(dto.outsideVms.find((v) => v.vmName === 'TS01')).toMatchObject({ previousCoverage: 'agent' });
    expect(dto.outsideVms.map((v) => v.vmName)).toContain('DC');
  });

  it('Veeam con 401 → reachable false', async () => {
    veeam.getCoverage.mockRejectedValue({ message: 'Request failed with status code 401', response: { status: 401 } });
    const dto = await svc.getForTask('t1');
    expect(dto.servers[0].reachable).toBe(false);
    expect(dto.servers[0].errorKind).toBe('auth');
  });

  it('servidor deshabilitado en Admin → no se conecta, aviso "disabled" y modo manual', async () => {
    configRepo.find.mockResolvedValue([{ id: 'v1', host: 'acme.ondravirtual.com.ar', port: 9419, isEnabled: false }]);
    const dto = await svc.getForTask('t1');
    expect(veeam.getCoverage).not.toHaveBeenCalled();
    expect(dto.servers).toEqual([{ key: 'VEEAM:v1', host: 'acme.ondravirtual.com.ar', port: 9419, version: null, reachable: false, error: null, errorKind: 'disabled' }]);
  });

  it('cliente sin config Veeam → server null', async () => {
    configRepo.find.mockResolvedValue([]);
    const dto = await svc.getForTask('t1');
    expect(dto.servers).toEqual([]);
    expect(veeam.getCoverage).not.toHaveBeenCalled();
  });

  it('host FQDN: no cruza el servidor Veeam con InfraDoc ni suma faltante', async () => {
    configRepo.find.mockResolvedValue([{ id: 'v1', host: 'acme.ondravirtual.com.ar', port: 9419, isEnabled: true }]);
    const dto = await svc.getForTask('t1');
    expect(dto.servers[0]).toEqual({ key: 'VEEAM:v1', host: 'acme.ondravirtual.com.ar', port: 9419, version: '12.3', reachable: true, error: null, errorKind: null });
    expect(dto.docMissing).toEqual([]);
  });

  it('sin log de servidores con nombres → vmwareAvailable false', async () => {
    logsBy(TaskType.VEEAM_BACKUP, veeamLog);
    const dto = await svc.getForTask('t1');
    expect(dto.vmwareAvailable).toBe(false);
  });

  it('réplicas: último punto = última corrida del job', async () => {
    veeam.getCoverage.mockResolvedValue({ version: '12', jobs: [
      { id: 'r1', name: 'Replicas', kind: 'replica', disabled: false, retention: null, vms: [{ name: 'DC', fullsInMonth: 0, lastPointAt: null }] },
    ] });
    const last = new Date().toISOString();
    veeam.getJobStatuses.mockResolvedValue([{ jobId: 'r1', jobName: 'Replicas', lastRunAt: last }]);
    const dto = await svc.getForTask('t1');
    expect(dto.jobs[0]).toMatchObject({ kind: 'replica', lastPointAt: last, state: 'ok' });
  });

  it('agent: reconoce la VM de InfraDoc por IP', async () => {
    infrastructure.getClientInfrastructure.mockResolvedValue({
      esxiHosts, windowsVMs: [{ name: 'TS01', ip: '10.0.0.5' }], domainControllers: [{ name: 'DC', ip: null }], linuxVMs: [],
    });
    veeam.getCoverage.mockResolvedValue({ version: '12', jobs: [
      { id: 'a1', name: 'Disco_E', kind: 'agent', disabled: false, retention: null,
        agentHost: { fqdn: 'srv.acme.local', ip: '10.0.0.5' },
        vms: [{ name: '10.0.0.5', fullsInMonth: 2, lastPointAt: new Date().toISOString() }] },
    ] });
    const dto = await svc.getForTask('t1');
    expect(dto.jobs[0].vms[0]).toMatchObject({ vmName: 'TS01', inInfradoc: true });
    expect(dto.outsideVms.map((v) => v.vmName)).toEqual(['DC']);
  });

  it('busca el arrastre en el último log VEEAM_BACKUP anterior a la tarea', async () => {
    await svc.getForTask('t1');
    const veeamCall = logRepo.findOne.mock.calls.map((c) => c[0]).find((o) => o.where.task.type === TaskType.VEEAM_BACKUP);
    expect(veeamCall.where.task.clientId).toBe('c1');
    expect(veeamCall.where.task.id).toBeDefined(); // excluye la tarea actual
    expect(veeamCall.order).toEqual({ task: { scheduledDate: 'DESC' } });
  });

  describe('hosts ESXi (cobertura)', () => {
    it('host con URL de VMware (344–348) → health check en vivo con host:puerto', async () => {
      infrastructure.getClientInfrastructure.mockResolvedValue({
        esxiHosts: [{ assetId: 1, name: 'esxi01', uri1: 'https://esxi01.acme.com:344', uri2: null }],
        windowsVMs: [{ name: 'TS01' }], domainControllers: [{ name: 'DC' }], linuxVMs: [],
      });
      vmware.runHealthCheck.mockResolvedValue({ vms: { names: ['DC', 'TS01', 'APP-NEW'] } });
      const dto = await svc.getForTask('t1');
      expect(vmware.runHealthCheck).toHaveBeenCalledWith('esxi01.acme.com:344', 10_000);
      expect(dto.hosts).toEqual([{ name: 'esxi01', source: 'live', at: expect.any(String), vms: ['DC', 'TS01', 'APP-NEW'] }]);
      expect(dto.vmwareAvailable).toBe(true);
    });

    it('si el host no responde, usa sus VMs del último mantenimiento de servidores', async () => {
      infrastructure.getClientInfrastructure.mockResolvedValue({
        esxiHosts: [{ assetId: 1, name: 'esxi01', uri1: 'esxi01.acme.com:344', uri2: null }],
        windowsVMs: [{ name: 'TS01' }], domainControllers: [{ name: 'DC' }], linuxVMs: [],
      });
      vmware.runHealthCheck.mockRejectedValue(new Error('El host ESXi no respondió en 30 segundos'));
      const dto = await svc.getForTask('t1');
      expect(dto.hosts).toEqual([{ name: 'esxi01', source: 'log', at: '2026-12-03T10:00:00.000Z', vms: ['DC', 'TS01'] }]);
    });

    it('host sin URL ni log → source none, sin VMs', async () => {
      infrastructure.getClientInfrastructure.mockResolvedValue({
        esxiHosts: [{ assetId: 9, name: 'esxi09', uri1: null, uri2: null }],
        windowsVMs: [{ name: 'TS01' }], domainControllers: [], linuxVMs: [],
      });
      const dto = await svc.getForTask('t1');
      expect(dto.hosts).toEqual([{ name: 'esxi09', source: 'none', at: null, vms: [] }]);
      expect(dto.vmwareAvailable).toBe(false);
      expect(vmware.runHealthCheck).not.toHaveBeenCalled();
    });

    it('devuelve la lista de VMs de InfraDoc', async () => {
      const dto = await svc.getForTask('t1');
      expect(dto.infradocVms).toEqual(['TS01', 'DC']);
    });
  });

  it('prueba de restore: ciclo desde los logs Veeam anteriores del cliente', async () => {
    logRepo.find.mockResolvedValue([
      { task: { scheduledDate: '2026-11-01' }, payload: { type: 'VEEAM_BACKUP', vms: [], notes: null,
        restoreTest: { done: true, cycle: 1, vmName: 'DC', type: 'files', what: null, pointDate: null, durationMin: 5, result: 'ok', note: null, completesCycle: false } } },
    ]);
    const dto = await svc.getForTask('t1');
    expect(dto.restore).toEqual({ cycle: 1, tested: [{ vmName: 'DC', at: '2026-11-01' }], last: { vmName: 'DC', at: '2026-11-01', result: 'ok', type: 'files' } });
    expect(logRepo.find.mock.calls[0][0].where.task).toEqual(expect.objectContaining({ clientId: 'c1', type: TaskType.VEEAM_BACKUP }));
  });

  it('tarea de otro tipo → BadRequestException', async () => {
    taskRepo.findOne.mockResolvedValue({ ...task, type: TaskType.QNAP_MAINTENANCE });
    await expect(svc.getForTask('t1')).rejects.toBeInstanceOf(BadRequestException);
  });
});
